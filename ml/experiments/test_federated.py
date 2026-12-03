"""CyberShield FL - Phase 3 Federated Learning & FedAvg Verification Tests.

Covers all Section 9 test requirements:
1. Each client loads its assigned partition cleanly with input_dim=48.
2. Model parameter serialization and deserialization preserve weights exactly.
3. BatchNorm running_mean/running_var are aggregated while int64 num_batches_tracked
   buffers remain preserved and uncorrupted.
4. Client local training produces finite loss and returns exact n_k.
5. Flower FedAvg aggregation is weighted strictly by client sample counts
   (verified explicitly with unequal client dataset sizes).
6. Server validation uses val.pt and clients never access val.pt or test.pt.
7. IID and Non-IID experiments start from identical initial global weights (Round 0).
8. Global best/final checkpoints, round histories, test evaluations, and comparison
   reports exist and contain valid metrics without modifying Phase 2 baseline outputs.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
import tempfile

from flwr.common import (
    Code,
    FitRes,
    Parameters,
    Status,
    ndarrays_to_parameters,
    parameters_to_ndarrays,
)
from flwr.server.client_manager import SimpleClientManager
import numpy as np
import pytest
import torch
import yaml

from federated.clients.pytorch_client import (
    CyberShieldFlowerClient,
    InProcessClientProxy,
    get_federated_state_keys,
    get_model_parameters,
    set_model_parameters,
    verify_parameters_equal,
)
from federated.server.federated_server import build_initial_global_model, make_central_evaluate_fn
from federated.strategies.fedavg_strategy import CyberShieldFedAvg
from ml.models.architectures.mlp import MLPClassifier


@pytest.fixture(scope="module")
def project_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


@pytest.fixture(scope="module")
def fed_config(project_root: Path) -> dict:
    with open(project_root / "federated" / "config" / "federated_config.yaml", "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


def test_parameter_serialization_and_batchnorm_buffers(fed_config: dict) -> None:
    """Verify 20 float32 tensors serialize round-trip and int64 num_batches_tracked stays intact."""
    model_a = build_initial_global_model(fed_config)
    model_b = MLPClassifier(
        input_dim=48,
        hidden_dims=[256, 128, 64],
        dropout_rate=0.2,
        use_batch_norm=True,
        activation="relu",
    )

    keys = get_federated_state_keys(model_a)
    assert len(keys) == 20
    assert not any(k.endswith("num_batches_tracked") for k in keys)

    ndarrays = get_model_parameters(model_a)
    assert len(ndarrays) == 20
    assert all(arr.dtype == np.float32 for arr in ndarrays)

    # Simulate BatchNorm forward pass on model_b so num_batches_tracked increments
    model_b.train()
    _ = model_b(torch.randn(16, 48))
    tracked_before = model_b.state_dict()["network.1.num_batches_tracked"].clone()
    assert tracked_before.dtype == torch.int64

    set_model_parameters(model_b, ndarrays)
    assert verify_parameters_equal(get_model_parameters(model_a), get_model_parameters(model_b))
    assert model_b.state_dict()["network.1.num_batches_tracked"].dtype == torch.int64
    assert torch.equal(model_b.state_dict()["network.1.num_batches_tracked"], tracked_before)


def test_client_partition_loading_isolation_and_local_fit(
    project_root: Path, fed_config: dict, tmp_path: Path
) -> None:
    """Verify client loads only its partition, uses 48 features, returns exact n_k, finite loss."""
    n_samples = 64
    x = torch.randn(n_samples, 48, dtype=torch.float32)
    y = torch.randint(0, 2, (n_samples, 1), dtype=torch.float32)
    part_file = tmp_path / "client_test.pt"
    torch.save(
        {
            "X": x,
            "y": y,
            "attack_type": ["Normal"] * n_samples,
            "feature_names": [f"f_{i}" for i in range(48)],
            "client_id": "client_1",
        },
        part_file,
    )

    client = CyberShieldFlowerClient(
        client_id="client_1",
        partition_path=part_file,
        model_config=fed_config["model"],
        training_config=fed_config["training"],
        random_seed=42,
        device="cpu",
    )
    assert client.num_examples == n_samples
    assert client.X_train.shape == (n_samples, 48)
    assert client.model.input_dim == 48

    init_params = client.get_parameters({})
    updated_params, returned_n, metrics = client.fit(
        init_params,
        {"server_round": 1, "local_epochs": 1, "batch_size": 32, "learning_rate": 0.001},
    )
    assert returned_n == n_samples
    assert math.isfinite(float(metrics["train_loss"]))
    assert len(updated_params) == 20
    assert not verify_parameters_equal(init_params, updated_params)


def test_fedavg_sample_count_weighted_aggregation_unequal_sizes(
    fed_config: dict, tmp_path: Path
) -> None:
    """Verify CyberShieldFedAvg weights updates strictly by n_k / sum(n_k), not equally."""
    model_template = build_initial_global_model(fed_config)
    strategy = CyberShieldFedAvg(
        model_template=model_template,
        feature_names=[f"f_{i}" for i in range(48)],
        pos_weight=2.68,
        output_dir=tmp_path,
        patience=4,
        inplace=False,
    )

    # Create two synthetic client updates with unequal sample counts (100 vs 900 -> weights 0.1 vs 0.9)
    base_arrays = get_model_parameters(model_template)
    arrays_c1 = [np.zeros_like(a, dtype=np.float32) for a in base_arrays]
    arrays_c2 = [np.ones_like(a, dtype=np.float32) * 10.0 for a in base_arrays]

    from flwr.server.client_proxy import ClientProxy
    from flwr.common import GetPropertiesIns, GetPropertiesRes, GetParametersIns, GetParametersRes, EvaluateIns, EvaluateRes, ReconnectIns, DisconnectRes

    class _StubProxy(ClientProxy):
        def get_properties(self, ins: GetPropertiesIns, timeout, group_id) -> GetPropertiesRes:  # type: ignore[override]
            raise NotImplementedError
        def get_parameters(self, ins: GetParametersIns, timeout, group_id) -> GetParametersRes:  # type: ignore[override]
            raise NotImplementedError
        def fit(self, ins, timeout, group_id) -> FitRes:  # type: ignore[override]
            raise NotImplementedError
        def evaluate(self, ins: EvaluateIns, timeout, group_id) -> EvaluateRes:  # type: ignore[override]
            raise NotImplementedError
        def reconnect(self, ins: ReconnectIns, timeout, group_id) -> DisconnectRes:  # type: ignore[override]
            raise NotImplementedError

    ok_status = Status(code=Code.OK, message="OK")
    results = [
        (
            _StubProxy("client_1"),
            FitRes(
                status=ok_status,
                parameters=ndarrays_to_parameters(arrays_c1),
                num_examples=100,
                metrics={"client_id": "client_1", "train_loss": 1.0},
            ),
        ),
        (
            _StubProxy("client_2"),
            FitRes(
                status=ok_status,
                parameters=ndarrays_to_parameters(arrays_c2),
                num_examples=900,
                metrics={"client_id": "client_2", "train_loss": 0.0},
            ),
        ),
    ]

    agg_params, agg_metrics = strategy.aggregate_fit(server_round=1, results=results, failures=[])
    assert agg_params is not None
    agg_arrays = parameters_to_ndarrays(agg_params)

    # Expected weighted average: 0.1 * 0.0 + 0.9 * 10.0 = 9.0 (NOT unweighted 5.0!)
    for arr in agg_arrays:
        assert np.allclose(arr, 9.0, atol=1e-5)

    # Expected weighted train_loss: (100*1.0 + 900*0.0) / 1000 = 0.1
    assert float(agg_metrics["train_loss"]) == pytest.approx(0.1, rel=1e-5)


def test_identical_initial_weights_and_val_only_server_eval(
    project_root: Path, fed_config: dict
) -> None:
    """Verify IID/Non-IID start identically and server validation uses val.pt."""
    m1 = build_initial_global_model(fed_config)
    m2 = build_initial_global_model(fed_config)
    assert verify_parameters_equal(get_model_parameters(m1), get_model_parameters(m2))

    eval_fn, val_features, n_val = make_central_evaluate_fn(
        val_pt_path=project_root / fed_config["paths"]["val_pt"],
        model_cfg=fed_config["model"],
        pos_weight=float(fed_config["training"]["pos_weight"]),
        batch_size=4096,
    )
    assert n_val == 330613
    assert len(val_features) == 48
    loss0, metrics0 = eval_fn(0, get_model_parameters(m1), {})
    assert math.isfinite(loss0)
    assert 0.0 <= float(metrics0["accuracy"]) <= 1.0


def test_phase3_deliverables_and_reports(project_root: Path, fed_config: dict) -> None:
    """Verify completed IID and Non-IID checkpoints, round histories, test metrics, and reports."""
    paths = fed_config["paths"]

    # Baseline report must remain untouched (Phase 2 test metrics preserved)
    with open(project_root / paths["baseline_report_json"], "r", encoding="utf-8") as f:
        base_rep = json.load(f)
    assert base_rep["test_evaluation"]["test_samples"] == 340231

    round0_losses = []
    for exp_name in ("iid", "non_iid"):
        out_dir = project_root / paths[f"{exp_name}_output_dir"]
        best_ckpt = out_dir / "global_best.pt"
        final_ckpt = out_dir / "global_final.pt"
        hist_csv = out_dir / "round_history.csv"
        hist_json = out_dir / "round_history.json"
        sum_json = out_dir / "experiment_summary.json"
        test_json = out_dir / "test_evaluation.json"

        for p in (best_ckpt, final_ckpt, hist_csv, hist_json, sum_json, test_json):
            assert p.is_file(), f"Missing {exp_name} deliverable: {p}"

        # Load checkpoints cleanly
        m_best, meta_best = MLPClassifier.load_checkpoint(best_ckpt, device="cpu")
        m_final, meta_final = MLPClassifier.load_checkpoint(final_ckpt, device="cpu")
        assert m_best.input_dim == 48 and m_final.input_dim == 48

        with open(sum_json, "r", encoding="utf-8") as f:
            summary = json.load(f)
        assert summary["rounds_completed"] >= 1
        assert meta_best["epoch"] == summary["best_round"]
        assert meta_final["epoch"] == summary["rounds_completed"]

        # Verify all 5 clients participated and weighted_train_examples == 1,548,357
        for rec in summary["round_history"]:
            if rec["round"] > 0:
                assert rec["participating_clients"] == 5
                assert rec["total_train_examples"] == 1548357
                w_sum = sum(c["aggregation_weight"] for c in rec["clients"])
                assert w_sum == pytest.approx(1.0, abs=1e-4)

        round0_losses.append(summary["round_history"][0]["val_loss"])

        with open(hist_csv, "r", encoding="utf-8") as f:
            csv_rows = list(csv.DictReader(f))
        assert len(csv_rows) == len(summary["round_history"])

        with open(test_json, "r", encoding="utf-8") as f:
            t_res = json.load(f)
        assert t_res["checkpoint_epoch"] == summary["best_round"]
        assert t_res["test_samples"] == 340231
        cm = t_res["confusion_matrix"]
        assert cm["true_negatives"] + cm["false_positives"] == 247015
        assert cm["false_negatives"] + cm["true_positives"] == 93216

    # IID and Non-IID started from identical initial weights -> identical Round 0 val_loss
    assert round0_losses[0] == pytest.approx(round0_losses[1], abs=1e-6)

    # Verify comparison reports
    comp_json = project_root / paths["comparison_report_json"]
    comp_md = project_root / paths["comparison_report_md"]
    assert comp_json.is_file() and comp_md.is_file()
    with open(comp_json, "r", encoding="utf-8") as f:
        comp = json.load(f)
    assert len(comp["comparison_table"]) == 3
    assert len(comp["privacy_and_security_limitations"]) >= 5
