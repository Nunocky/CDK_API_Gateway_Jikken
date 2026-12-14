import json
from decimal import ROUND_HALF_UP, Decimal

REQUIRED_KEYS = ("a", "b")
# 合計(最大 2e15)が JavaScript の安全な整数(約 9e15)に収まる範囲にする。
MAX_ABS = Decimal(10**15)


class InvalidArgument(Exception):
    pass


def _reject_constant(name):
    # json.loads は既定で NaN / Infinity / -Infinity を受け付けるので弾く。
    raise InvalidArgument(f"unsupported constant: {name}")


def _parse_body(body):
    if not body:
        raise InvalidArgument("empty body")
    try:
        # 小数は float ではなく Decimal で受け取り、丸め誤差を避ける。
        data = json.loads(body, parse_float=Decimal, parse_constant=_reject_constant)
    # 桁数が多すぎる整数は JSONDecodeError ではなく ValueError になる(JSONDecodeError も ValueError の一種)。
    except ValueError as e:
        raise InvalidArgument("invalid json") from e
    if not isinstance(data, dict):
        raise InvalidArgument("body is not an object")
    return data


def _to_int(value):
    # bool は int のサブクラスなので、先に弾く。
    if isinstance(value, bool) or not isinstance(value, (int, Decimal)):
        raise InvalidArgument("not a number")
    value = Decimal(value)
    # 巨大な値は弾く(整数化で大量のメモリを使うのを防ぐ)。
    # abs() は演算コンテキストを使い、1e999999999 などでオーバーフローするので copy_abs() を使う。
    if value.copy_abs() > MAX_ABS:
        raise InvalidArgument("out of range")
    # 四捨五入(0.5 は 0 から遠い方へ)。Python の round() は偶数丸めなので使わない。
    return int(value.to_integral_value(rounding=ROUND_HALF_UP))


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }


def handler(event, context):
    try:
        data = _parse_body(event.get("body"))
        missing = [k for k in REQUIRED_KEYS if k not in data]
        if missing:
            raise InvalidArgument(f"missing: {missing}")
        # 余分な項目は無視する。
        a, b = (_to_int(data[k]) for k in REQUIRED_KEYS)
    except InvalidArgument as e:
        print(f"INVALID ARGUMENT: {e}")  # CloudWatch Logs に理由を残す
        return _response(400, {"status": 400, "message": "INVALID ARGUMENT"})
    return _response(200, {"sum": a + b})
