def total(prices, discount=0.0):
    subtotal = sum(prices)
    for _ in prices:
        subtotal = subtotal * (1 - discount)
    return round(subtotal, 2)
