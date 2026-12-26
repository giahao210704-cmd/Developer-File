import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "vcn", Path(__file__).resolve().parents[1] / "fusion-agent-mvp/ops/vcn.py"
)
vcn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vcn)


class VcnTests(unittest.TestCase):
    env = dict(
        VCN_PRIVATE_IP="10.0.1.5",
        VCN_SUBNET="10.0.1.0/24",
        OCI_VNIC_OCID="ocid1.vnic.oc1.example.test",
    )

    def test_no_public_or_wrong_subnet(self):
        for ip, cidr in [
            ("203.0.113.2", "203.0.113.0/24"),
            ("10.0.2.5", "10.0.1.0/24"),
            ("10.0.1.5", "0.0.0.0/0"),
        ]:
            with self.assertRaises(ValueError):
                vcn.target(dict(self.env, VCN_PRIVATE_IP=ip, VCN_SUBNET=cidr))

    def test_attachment_must_match_metadata_and_local_nic(self):
        expected = vcn.target(self.env)
        addr, subnet, ocid = expected
        info = dict(vnicId=ocid, privateIp=str(addr), subnetCidrBlock=str(subnet))
        devices = [dict(flags=["UP"], addr_info=[dict(local=str(addr))])]
        vcn.verify(expected, [info], devices)
        for change in [
            dict(vnicId="other"),
            dict(privateIp="10.0.1.6"),
            dict(subnetCidrBlock="10.0.0.0/16"),
        ]:
            with self.assertRaises(ValueError):
                vcn.verify(expected, [info | change], devices)
        with self.assertRaises(ValueError):
            vcn.verify(expected, [info], [])
