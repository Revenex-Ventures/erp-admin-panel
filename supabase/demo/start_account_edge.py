"""Provision the isolated demo Edge sibling without deleting the original.

Run with authorized Docker access in the WSL distro that owns
revenex-acceptance-local. Never print or persist Docker environment values.
"""
import json
import os
import subprocess
import tempfile

ORIGINAL = "supabase_edge_runtime_revenex-acceptance-local_before_demo"
DEMO = "supabase_edge_runtime_revenex-acceptance-local_demo"
NETWORK = "revenex-acceptance-local"
MAIN = "/var/lib/revenex-acceptance-local/edge-main-index.ts"


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def inspect(name):
    return json.loads(docker("inspect", name))[0]


def configured(item):
    env = dict(entry.split("=", 1) for entry in item["Config"]["Env"] if "=" in entry)
    aliases = set((item["NetworkSettings"]["Networks"].get(NETWORK) or {}).get("Aliases") or [])
    return (env.get("ADMIN_ACCOUNTS_ENABLED") == "true"
            and env.get("REVENEX_DEMO_STACK") == "true"
            and {"edge_runtime", "supabase_edge_runtime_revenex-acceptance-local"}.issubset(aliases)
            and item["State"]["Running"])


def main():
    names = set(docker("ps", "-a", "--format", "{{.Names}}").splitlines())
    if ORIGINAL not in names:
        raise RuntimeError("The preserved isolated Edge container is absent; no change made.")
    if DEMO in names:
        if not configured(inspect(DEMO)):
            raise RuntimeError("Existing demo Edge requires operator inspection; no change made.")
        print("Isolated demo account Edge is configured and running.")
        return
    original = inspect(ORIGINAL)
    if NETWORK not in original["NetworkSettings"]["Networks"]:
        raise RuntimeError("Preserved Edge is not on the isolated network; no change made.")

    # The Supabase CLI placed its main service in the original writable layer.
    # Copy that source only; the original container and every volume remain intact.
    subprocess.check_call(["docker", "cp", f"{ORIGINAL}:/root/index.ts", MAIN], stdout=subprocess.DEVNULL)
    os.chmod(MAIN, 0o600)
    config = original["Config"]
    values = [entry for entry in config["Env"] if not entry.startswith(("ADMIN_ACCOUNTS_ENABLED=", "REVENEX_DEMO_STACK="))]
    values.extend(("ADMIN_ACCOUNTS_ENABLED=true", "REVENEX_DEMO_STACK=true"))
    if any("\n" in entry or "\r" in entry for entry in values):
        raise RuntimeError("Multiline environment value; no demo container created.")
    path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", prefix="revenex-edge-", suffix=".env", dir="/tmp", delete=False) as file:
            path = file.name
            os.chmod(path, 0o600)
            file.write("\n".join(values) + "\n")
        docker("run", "--detach", "--name", DEMO, "--network", NETWORK,
               "--volumes-from", ORIGINAL, "--workdir", config["WorkingDir"],
               "--mount", f"type=bind,source={MAIN},target=/root/index.ts,readonly",
               "--env-file", path, "--restart", "unless-stopped",
               "--entrypoint", config["Entrypoint"][0], config["Image"], *config["Cmd"])
    finally:
        if path:
            os.unlink(path)

    # Change only the network endpoints. No container or volume is removed.
    docker("network", "disconnect", NETWORK, ORIGINAL)
    docker("network", "connect", "--alias", ORIGINAL, NETWORK, ORIGINAL)
    docker("network", "disconnect", NETWORK, DEMO)
    docker("network", "connect", "--alias", "supabase_edge_runtime_revenex-acceptance-local",
           "--alias", "edge_runtime", NETWORK, DEMO)
    if not configured(inspect(DEMO)):
        raise RuntimeError("Demo Edge did not retain its enabled flags and aliases.")
    print("Isolated demo account Edge is configured and running; original preserved.")


if __name__ == "__main__":
    try:
        main()
    except (subprocess.CalledProcessError, FileNotFoundError, RuntimeError) as error:
        # Docker output can contain configuration values; never echo it here.
        print(str(error) if isinstance(error, RuntimeError) else "Docker operation failed; inspect service state without printing environment values.")
        raise SystemExit(1)
