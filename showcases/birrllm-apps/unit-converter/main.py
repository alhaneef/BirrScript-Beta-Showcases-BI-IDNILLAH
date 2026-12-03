TABLE = {
    "km to mi": 0.621371, "mi to km": 1.609344,
    "kg to lb": 2.204623, "lb to kg": 0.453592,
    "m to ft": 3.28084, "ft to m": 0.3048}

def convert(value, from_unit, to_unit):
    key = from_unit + " to " + to_unit
    if key in TABLE:
        return value * TABLE[key]
    if from_unit == "c" and to_unit == "f":
        return value * 9 / 5 + 32
    if from_unit == "f" and to_unit == "c":
        return (value - 32) * 5 / 9
    raise ValueError("unknown unit pair")

print(convert(10, "km", "mi"))
print(convert(37, "c", "f"))