# Demo snippets

Use these — you already know what issues they should surface, so you can
narrate confidently on stage instead of reacting live.

## 1. SQL injection + hardcoded secret (Python)
```python
import sqlite3

DB_PASSWORD = "sk_live_49fj2k3l4j2k3l4"

def get_user(user_id):
    conn = sqlite3.connect("app.db")
    query = "SELECT * FROM users WHERE id = " + user_id
    cursor = conn.execute(query)
    return cursor.fetchone()
```
Expect: Critical SQL injection, Critical hardcoded credential, resource leak (connection never closed).

## 2. N+1 query + bare except (Python)
```python
def get_orders_with_items(order_ids, db):
    orders = []
    for oid in order_ids:
        order = db.query("SELECT * FROM orders WHERE id = ?", oid)
        try:
            items = db.query("SELECT * FROM items WHERE order_id = ?", oid)
        except:
            items = []
        order["items"] = items
        orders.append(order)
    return orders
```
Expect: Warning N+1 query problem, Suggestion overly broad exception catching.

## 3. Weak crypto + magic numbers (JavaScript)
```javascript
const crypto = require("crypto");

function hashPassword(password) {
  return crypto.createHash("md5").update(password).digest("hex");
}

function calculateDiscount(price) {
  if (price > 500) {
    return price * 0.85;
  }
  return price * 0.95;
}
```
Expect: Critical weak crypto (MD5 for passwords), Suggestion magic numbers.
