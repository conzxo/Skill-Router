from cart import total

def test_no_discount():
    assert total([10, 20]) == 30

def test_discount():
    assert total([10, 20], discount=0.1) == 27
