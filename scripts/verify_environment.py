"""CyberShield FL - Environment & Hardware Verification Utility.

Checks Python runtime, PyTorch installation, CPU/GPU hardware,
memory, disk storage, and core ML/FL package availability.
"""

from __future__ import annotations

import os
import platform
import shutil
import sys


def format_bytes(num_bytes: int) -> str:
    """Format bytes into human-readable gigabytes string."""
    gb = num_bytes / (1024**3)
    return f"{gb:.2f} GB"


def check_system() -> dict[str, str]:
    """Inspect host operating system, processor, and architecture."""
    return {
        "OS": f"{platform.system()} {platform.release()} ({platform.version()})",
        "Architecture": platform.machine(),
        "Processor": platform.processor(),
        "Python Version": sys.version.split()[0],
        "Python Executable": sys.executable,
    }


def check_hardware() -> dict[str, str]:
    """Inspect memory, CPU cores, and storage availability."""
    info: dict[str, str] = {}
    
    # CPU Cores
    cores = os.cpu_count() or 1
    info["CPU Cores (Logical)"] = str(cores)
    
    # Disk Space (Current drive)
    cwd = os.getcwd()
    total, used, free = shutil.disk_usage(cwd)
    info["Current Disk Total"] = format_bytes(total)
    info["Current Disk Free"] = format_bytes(free)

    # Memory check via psutil if present, or Windows API
    try:
        import psutil  # type: ignore
        mem = psutil.virtual_memory()
        info["Total RAM"] = format_bytes(mem.total)
        info["Available RAM"] = format_bytes(mem.available)
    except ImportError:
        info["RAM Info"] = "psutil not installed; see Phase 0 Environment Report"

    return info


def check_pytorch() -> dict[str, str]:
    """Inspect PyTorch installation and device capabilities."""
    info: dict[str, str] = {}
    try:
        import torch

        info["PyTorch Installed"] = "True"
        info["PyTorch Version"] = torch.__version__
        cuda_avail = torch.cuda.is_available()
        info["CUDA Available"] = str(cuda_avail)
        if cuda_avail:
            info["CUDA Device Name"] = torch.cuda.get_device_name(0)
            info["CUDA Device Count"] = str(torch.cuda.device_count())
        else:
            info["Execution Target"] = "CPU (Intel Iris Xe / Multi-core Optimized)"
            info["PyTorch Thread Count"] = str(torch.get_num_threads())
    except ImportError:
        info["PyTorch Installed"] = "False (Not yet installed in current environment)"

    return info


def check_packages() -> dict[str, str]:
    """Inspect status of core dependencies."""
    packages = ["numpy", "pandas", "sklearn", "flwr", "yaml", "pydantic"]
    results: dict[str, str] = {}
    for pkg in packages:
        try:
            mod = __import__(pkg)
            version = getattr(mod, "__version__", "Installed")
            results[pkg] = version
        except ImportError:
            results[pkg] = "Missing"
    return results


def main() -> None:
    print("=" * 70)
    print(" CYBERSHIELD FL - ENVIRONMENT VERIFICATION ")
    print("=" * 70)

    print("\n[1] System Information:")
    for k, v in check_system().items():
        print(f"  - {k:<25}: {v}")

    print("\n[2] Hardware Resources:")
    for k, v in check_hardware().items():
        print(f"  - {k:<25}: {v}")

    print("\n[3] PyTorch & Device Support:")
    for k, v in check_pytorch().items():
        print(f"  - {k:<25}: {v}")

    print("\n[4] Core Packages Status:")
    for k, v in check_packages().items():
        print(f"  - {k:<25}: {v}")

    print("\n" + "=" * 70)


if __name__ == "__main__":
    main()
