"""Safely restore local Supabase Edge service discovery in place.

The helper never stops, renames, removes, or recreates containers and does not
read container environment variables. Run in the WSL distribution that owns the
isolated Docker network after Docker access is available.
"""
import json
import subprocess
import sys

PROJECT = "revenex-acceptance-local"
NETWORK = PROJECT
CONTAINER = f"supabase_edge_runtime_{PROJECT}"
ALIASES = {CONTAINER, "edge_runtime"}


def docker(*args: str) -> str:
    result = subprocess.run(
        ["docker", *args], check=True, capture_output=True, text=True
    )
    return result.stdout.strip()


def inspect_networks() -> dict:
    return json.loads(docker("inspect", "--format", "{{json .NetworkSettings.Networks}}", CONTAINER))


def repair() -> None:
    names = docker("ps", "-a", "--format", "{{.Names}}").splitlines()
    if CONTAINER not in names:
        raise RuntimeError("Expected Edge container is absent; no container was changed.")
    networks = inspect_networks()
    if NETWORK not in networks:
        docker("network", "connect", "--alias", CONTAINER, "--alias", "edge_runtime", NETWORK, CONTAINER)
    elif not ALIASES.issubset(set(networks[NETWORK].get("Aliases") or [])):
        # Reattaching only the network endpoint refreshes its DNS aliases while
        # preserving the existing container, image, mounts, and database state.
        docker("network", "disconnect", NETWORK, CONTAINER)
        docker("network", "connect", "--alias", CONTAINER, "--alias", "edge_runtime", NETWORK, CONTAINER)
    docker("update", "--restart", "unless-stopped", CONTAINER)
    running = docker("inspect", "--format", "{{.State.Running}}", CONTAINER).lower() == "true"
    if not running:
        docker("start", CONTAINER)
    verified = inspect_networks()
    actual = set((verified.get(NETWORK) or {}).get("Aliases") or [])
    if not ALIASES.issubset(actual):
        raise RuntimeError("Docker did not retain the expected network aliases.")
    print("Existing isolated Edge container is running with its expected network aliases.")


if __name__ == "__main__":
    try:
        repair()
    except (subprocess.CalledProcessError, FileNotFoundError, RuntimeError) as error:
        # Docker errors can contain unrelated runtime detail; report only the
        # command exit state and no command output or environment values.
        if isinstance(error, subprocess.CalledProcessError):
            print("Docker networking repair failed; inspect local Docker access and container state.", file=sys.stderr)
        else:
            print(str(error), file=sys.stderr)
        raise SystemExit(1)