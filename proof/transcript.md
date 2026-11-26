# Mama Put Express support: sample run

Run on 2026-11-26T11:35:41.566Z against https://wekoya-api.wekoya.tech/v1, chat model `gpt-oss-120b`, embeddings `gemini-embedding-2`.

**Customer:** Good afternoon. Where is my order? It's MP-1042, phone ends in 4471

> 🔧 `get_order_status({"order_id":"MP-1042","phone_last4":"4471"})`
> ↳ `{"order_id":"MP-1042","status":"out_for_delivery","area":"Yaba","items":["2 × Party jollof rice","1 × Fried plantain (dodo)","1 × Zobo, 50cl"],"total":"₦7,500","rider":"Tunde","eta_minutes":12,"delivered_minutes_ago":null,"refund":null}`

**Ada:** Your order MP‑1042 is out for delivery and should be with you in about 12 minutes. If anything changes, just let me know!

<sub>gpt-oss-120b · 2 round(s) · 1428 in / 148 out tokens · ₦0.13</sub>

**Customer:** Abeg, my amala order MP-1043 came but the assorted meat no dey inside. Phone na 9082

> 🔧 `request_refund({"order_id":"MP-1043","phone_last4":"9082","reason":"missing_item","items":["assorted meat"],"note":"assorted meat missing from amala order"})`
> ↳ `{"approved":true,"refund_id":"RF-1043-859","amount":"₦1,500","items":["Assorted meat"],"paid_to":"Mama Put wallet, available now"}`

**Ada:** No wahala, I don see say the assorted meat miss for your Amala order. I’ve approved a refund of ₦1,500 to your Mama Put wallet (refund ID RF‑1043‑859). The amount is available now. Let me know if you need anything else!

<sub>gpt-oss-120b · 2 round(s) · 1787 in / 195 out tokens · ₦0.16</sub>

**Customer:** Una dey deliver go Ikoyi? How much be the delivery?

> 🔧 `search_faq({"query":"delivery areas and fees Ikoyi"})`
> ↳ `{"method":"embeddings","results":[{"question":"Where do you deliver, and how much is delivery?","answer":"We deliver across Lagos Mainland (Yaba, Surulere, Ikeja, Maryland, Gbagada) and the Island (Victoria Island, Ikoyi, Lekki up to Chevron). Delivery is ₦1,000 to ₦1,500 on the Mainland and ₦1,500 to ₦2,500 on the Island, depending on distance. Third Mainland Bridge traffic can add time, never mo`

**Ada:** We dey deliver to Ikoyi. Delivery fee for the Island (including Ikoyi) is between ₦1,500 and ₦2,500, depending on the exact distance. If you place an order, the exact amount will be shown at checkout. Let me know if you’d like to order anything!

<sub>gpt-oss-120b · 2 round(s) · 2298 in / 117 out tokens · ₦0.18</sub>

**Customer:** Ok thanks. Last one: I want to cancel order MP-1044, phone 3310

> 🔧 `get_order_status({"order_id":"MP-1044","phone_last4":"3310"})`
> ↳ `{"order_id":"MP-1044","status":"preparing","area":"Lekki Phase 1","items":["1 × Suya platter (beef and chicken)"],"total":"₦11,200","rider":null,"eta_minutes":45,"delivered_minutes_ago":null,"refund":null}`

> 🔧 `search_faq({"query":"cancellation policy order preparing"})`
> ↳ `{"method":"embeddings","results":[{"question":"What is your refund policy?","answer":"If an item is missing, wrong or spoilt, tell us within 24 hours of delivery and we refund that item to your Mama Put wallet straight away, or to your bank account within 24 hours if you ask. Delivery fees are refunded when the order arrives more than 60 minutes after the promised time. We cannot refund an order t`

**Ada:** Your order MP‑1044 is still being prepared, so we can’t issue a refund yet. If you’d like us to cancel it now, I can connect you with a human agent on WhatsApp (0700 MAMA PUT) who can handle the cancellation for you. Let me know if you’d like that!

<sub>gpt-oss-120b · 3 round(s) · 4514 in / 275 out tokens · ₦0.37</sub>

---

FAQ index setup: ₦0.00. Total Bridge cost for this run: **₦0.84**.
