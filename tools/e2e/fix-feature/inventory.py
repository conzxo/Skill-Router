class Inventory:
    def __init__(self):
        self._stock = {}

    def add(self, name, units):
        if units <= 0:
            raise ValueError("units must be positive")
        self._stock[name] = self._stock.get(name, 0) + units

    def remove(self, name, units):
        have = self._stock.get(name, 0)
        if units <= 0 or units > have:
            raise ValueError(f"cannot remove {units} of {name}: {have} in stock")
        self._stock[name] = have - units

    def count(self, name):
        return self._stock.get(name, 0)
