import importlib.util
import json
import pathlib
import unittest

# lambda/sum/index.py を読み込む(各関数のファイル名が index.py で衝突するため名前を付けて読む)。
_path = pathlib.Path(__file__).resolve().parents[2] / "lambda" / "sum" / "index.py"
_spec = importlib.util.spec_from_file_location("sum_index", _path)
sum_index = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sum_index)


def call(body):
    res = sum_index.handler({"body": body}, None)
    return res["statusCode"], json.loads(res["body"])


INVALID = (400, {"status": 400, "message": "INVALID ARGUMENT"})


class SumTest(unittest.TestCase):
    def test_ok(self):
        self.assertEqual(call('{"a": 1, "b": 2}'), (200, {"sum": 3}))

    def test_negative(self):
        self.assertEqual(call('{"a": -5, "b": 2}'), (200, {"sum": -3}))

    def test_extra_keys_are_ignored(self):
        self.assertEqual(call('{"a": 1, "b": 2, "c": 100}'), (200, {"sum": 3}))

    def test_round_half_up_each_argument(self):
        # 2.5 → 3, 1.4 → 1
        self.assertEqual(call('{"a": 2.5, "b": 1.4}'), (200, {"sum": 4}))
        # 0.5 は 0 から遠い方へ: 0.5 → 1, -0.5 → -1
        self.assertEqual(call('{"a": 0.5, "b": 0.5}'), (200, {"sum": 2}))
        self.assertEqual(call('{"a": -0.5, "b": -0.5}'), (200, {"sum": -2}))
        # float だと 0.49999999999999999 は 0.5 になり 1 に丸められるが、Decimal なので 0
        self.assertEqual(call('{"a": 0.49999999999999999, "b": 0}'), (200, {"sum": 0}))

    def test_exponent_notation(self):
        self.assertEqual(call('{"a": 1e2, "b": 1}'), (200, {"sum": 101}))

    def test_missing_argument(self):
        for body in ('{"a": 1}', '{"b": 2}', "{}"):
            with self.subTest(body=body):
                self.assertEqual(call(body), INVALID)

    def test_not_a_number(self):
        for value in ('"1"', "null", "true", "false", "[1]", '{"x": 1}'):
            with self.subTest(value=value):
                self.assertEqual(call(f'{{"a": {value}, "b": 2}}'), INVALID)

    def test_nan_and_infinity(self):
        for value in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(value=value):
                self.assertEqual(call(f'{{"a": {value}, "b": 2}}'), INVALID)

    def test_range(self):
        self.assertEqual(call('{"a": 1e15, "b": -1e15}'), (200, {"sum": 0}))
        self.assertEqual(call('{"a": 1000000000000000, "b": 1000000000000000}'), (200, {"sum": 2 * 10**15}))
        for value in ("1000000000000001", "-1e16", "1e30", "1e999999999", "9" * 5000):
            with self.subTest(value=value[:20]):
                self.assertEqual(call(f'{{"a": {value}, "b": 1}}'), INVALID)

    def test_invalid_body(self):
        for body in (None, "", "{a: 1}", "[1, 2]", '"text"', "3"):
            with self.subTest(body=body):
                self.assertEqual(call(body), INVALID)


if __name__ == "__main__":
    unittest.main()
