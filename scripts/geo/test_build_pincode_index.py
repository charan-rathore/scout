"""Edge-case tests for build-pincode-index.py. Run: python3 -m unittest scripts/geo/test_build_pincode_index.py"""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location("bpi", pathlib.Path(__file__).with_name("build-pincode-index.py"))
bpi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bpi)


def row(pin, district="BENGALURU URBAN", state="KARNATAKA", lat="12.9", lng="77.6"):
    return {"Pincode": pin, "District": district, "StateName": state, "Latitude": lat, "Longitude": lng}


class BuildPincodeIndex(unittest.TestCase):
    def test_averages_coordinates_and_counts_offices(self):
        idx = bpi.build([row("560001", lat="12.0", lng="77.0"), row("560001", lat="14.0", lng="79.0")])
        self.assertEqual(idx["560001"]["offices"], 2)
        self.assertEqual(idx["560001"]["lat"], 13.0)
        self.assertEqual(idx["560001"]["lng"], 78.0)

    def test_keeps_every_district_when_a_pin_spans_several(self):
        idx = bpi.build([row("110001", district="NEW DELHI", state="DELHI"), row("110001", district="CENTRAL DELHI", state="DELHI")])
        self.assertEqual(idx["110001"]["districts"], ["CENTRAL DELHI", "NEW DELHI"])

    def test_drops_malformed_pincodes(self):
        idx = bpi.build([row(""), row("5600"), row("56000A"), row("5600011")])
        self.assertEqual(idx, {})

    def test_missing_or_zero_coordinates_leave_position_empty(self):
        idx = bpi.build([row("400001", lat="", lng=""), row("400001", lat="0", lng="0")])
        self.assertIsNone(idx["400001"]["lat"])
        self.assertIsNone(idx["400001"]["lng"])
        self.assertEqual(idx["400001"]["offices"], 2)

    def test_trims_whitespace_in_names(self):
        idx = bpi.build([row("411001", district=" PUNE ", state=" MAHARASHTRA ")])
        self.assertEqual(idx["411001"]["state"], "MAHARASHTRA")
        self.assertEqual(idx["411001"]["districts"], ["PUNE"])


if __name__ == "__main__":
    unittest.main()
