"""Release fingerprints of the five original CyberShield FL checkpoints.

Review changes separately from the weight files. Never learn new hashes at startup.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

CHECKPOINT_SHA256 = {
    "baseline_best": "519fb7e039f5eff66cd555b8d69e28310c1b3e7cf11e87dfdc502ffe0f00d124",
    "federated_iid_best": "157838601f1cead1467beb05934eaf3ef803e0e28069a72c8219d70df23641b6",
    "federated_iid_final": "7afaf993f04ce73cbf6db2e0335d1c4a89c8d7d1fbc72b2daf2c3181372048fe",
    "federated_non_iid_best": "7e5620e3cb52abcc7306f2f74c4c0de377386eea6354fe8b873d4d37edd73535",
    "federated_non_iid_final": "1326021b5085056c2e1270ee1a3d39085690c963e9fc21dca988aeaa80557c78",
}
MAX_CHECKPOINT_BYTES = 4 * 1024 * 1024


class CheckpointUnavailableError(Exception):
    """The checkpoint is unavailable or did not pass release checks."""


def verified_bytes(model_name: str, path: Path) -> bytes:
    """Return the exact bounded snapshot that passed the manifest check."""
    expected = CHECKPOINT_SHA256.get(model_name)
    if not expected:
        raise CheckpointUnavailableError("Checkpoint is outside the approved release.")
    try:
        if not path.is_file():
            raise CheckpointUnavailableError("Checkpoint file is unavailable.")
        with path.open("rb") as stream:
            data = stream.read(MAX_CHECKPOINT_BYTES + 1)
    except OSError:
        raise CheckpointUnavailableError("Checkpoint file is unreadable.") from None
    if len(data) > MAX_CHECKPOINT_BYTES or hashlib.sha256(data).hexdigest() != expected:
        raise CheckpointUnavailableError("Checkpoint integrity check failed.")
    return data
