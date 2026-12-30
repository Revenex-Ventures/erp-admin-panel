import unittest
from unittest.mock import patch
import start_local_edge as edge


class EdgeRepairTests(unittest.TestCase):
    def setUp(self):
        self.networks = {
            edge.NETWORK: {"Aliases": [edge.CONTAINER, "edge_runtime"]}
        }
        self.commands = []
        def run(*args):
            self.commands.append(args)
            if args[:3] == ("ps", "-a", "--format"):
                return edge.CONTAINER
            if args[:2] == ("inspect", "--format") and "NetworkSettings.Networks" in args[2]:
                return __import__("json").dumps(self.networks)
            if args[:2] == ("inspect", "--format") and "State.Running" in args[2]:
                return "true"
            if args[:2] == ("network", "disconnect"):
                self.networks.pop(edge.NETWORK, None)
                return ""
            if args[:2] == ("network", "connect"):
                self.networks[edge.NETWORK] = {"Aliases": [edge.CONTAINER, "edge_runtime"]}
                return ""
            return ""
        self.run = run

    def test_keeps_existing_healthy_container_and_aliases(self):
        with patch.object(edge, "docker", side_effect=self.run):
            edge.repair()
        self.assertNotIn("stop", [c[0] for c in self.commands])
        self.assertNotIn("rm", [c[0] for c in self.commands])
        self.assertNotIn("create", [c[0] for c in self.commands])
        self.assertIn(("update", "--restart", "unless-stopped", edge.CONTAINER), self.commands)

    def test_reconnects_only_network_endpoint_when_alias_is_missing(self):
        self.networks[edge.NETWORK] = {"Aliases": ["old_alias"]}
        with patch.object(edge, "docker", side_effect=self.run):
            edge.repair()
        self.assertIn(("network", "disconnect", edge.NETWORK, edge.CONTAINER), self.commands)
        self.assertTrue(any(c[:2] == ("network", "connect") for c in self.commands))
        self.assertNotIn("stop", [c[0] for c in self.commands])
        self.assertNotIn("rm", [c[0] for c in self.commands])
        self.assertNotIn("create", [c[0] for c in self.commands])


if __name__ == "__main__":
    unittest.main()