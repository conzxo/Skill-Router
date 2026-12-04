import unittest

from inventory import Inventory


class InventoryTest(unittest.TestCase):
    def test_add_and_count(self):
        inv = Inventory()
        inv.add("beans", 5)
        inv.add("beans", 3)
        self.assertEqual(inv.count("beans"), 8)

    def test_remove(self):
        inv = Inventory()
        inv.add("filters", 10)
        inv.remove("filters", 4)
        self.assertEqual(inv.count("filters"), 6)

    def test_cannot_remove_more_than_in_stock(self):
        inv = Inventory()
        inv.add("mugs", 2)
        with self.assertRaises(ValueError):
            inv.remove("mugs", 3)


if __name__ == "__main__":
    unittest.main()
