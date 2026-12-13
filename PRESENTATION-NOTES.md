# Play Zone – Presentation Notes for the CEO Meeting

**Proposal:** a modern booking website, admin panel and AI booking assistant for Play Zone, Johar Town.
**Show first:** the live demo link (works on phone and laptop), then the running local version if there's time.

---

## 1. The problems this solves

| Today | With the new system |
|---|---|
| Bookings happen only through **phone calls and messages**, so staff answer the same questions all day and all night | Customers see free slots and book in under a minute, **24/7**, with no call needed |
| **No prices or availability online**, so customers call just to ask "kal 8 baje khali hai?" | Live rate card and real-time slot grid (available / booked / blocked) |
| **Refund disputes** come from an unclear policy (reviews show customers care about refunds) | A clear Booking Policy page covering advance, cancellation and refund, shown before every booking and answered by the AI |
| Questions are answered **manually at all hours** | **PlayZone AI** answers in English and Roman Urdu, day and night, from live data |
| Double bookings and lost messages | Each slot can only be booked once, enforced by the database |
| No overview of the business | Dashboard: today's bookings, revenue this week/month, occupancy, busiest hours |

## 2. Main features

**For customers**
- Book a Slot: sport → date → tap free hours → automatic peak/off-peak total → details → **Pay at venue** or **Advance** (JazzCash/EasyPaisa + screenshot) → booking reference with a **Copy** button
- My Booking: check status with reference + phone
- Pricing & deals (student / weekday / corporate), Corporate & Events enquiries, Gallery, Booking Policy, Contact with map and **Call us** button
- Mobile-first design

**For Play Zone staff (admin panel)**
- Secure login (owner and staff roles, rate-limited, auto-logout)
- Bookings: filters, details, payment screenshot, one-click **Confirm / Complete / Cancel / No-show**, tap-to-call the customer, **manual bookings** for walk-ins and phone calls
- **New-booking counter** with alerts, auto-refresh every 30 seconds
- Slot calendar: block hours for maintenance or private events
- Edit everything without a developer: prices and time bands, slot length, opening hours, deals, sports (football/badminton can be switched on later), homepage text, policy, contact details, payment accounts, gallery and hero photos

## 3. The AI assistant – PlayZone AI

- Answers **"Is 9pm free tomorrow?"**, **"kal raat 10 baje slot khali hai?"**, **"1 ghante ka rate kya hai?"**, "How do I book?", "Where are you?", "Refund milega?"
- **Availability and prices are read live from the booking database**, never invented. Free slots appear as buttons that open the booking form pre-filled.
- Other questions are answered from Play Zone's own FAQ, policy and documents (RAG), with guardrails that block made-up prices or times.
- When it doesn't know, it says so and gives **0331 7776024**. The question then appears in the admin panel so the owner can add the answer in one click, and the bot gets smarter over time.
- It **never takes a booking itself** and never asks for payment details.
- It uses a small, low-cost Hugging Face model, and it keeps working (with FAQ answers) even if the AI service is down.

## 4. What we need from Play Zone

1. **Confirm prices** (peak / off-peak), slot length, player limits and any deals. The site currently shows clearly marked *sample* values.
2. **Approve the booking policy wording**: advance %, cancellation cut-off and refund rules.
3. **JazzCash / EasyPaisa account details** for advance payments.
4. **Real photos** of the arena (we used free stock photos for the demo and did not copy any photos from Google, Instagram or Facebook).
5. Which other sports to offer online (football / badminton), if any.
6. Who needs admin access (owner and staff accounts).

## 5. Next steps

| Step | Notes |
|---|---|
| Domain name | e.g. playzonejt.pk / playzone.com.pk |
| Hosting | API + database (PostgreSQL) on a managed host, website on a fast static host, with HTTPS |
| Online payments | JazzCash / EasyPaisa merchant integration to auto-confirm advances (instead of screenshots) |
| SMS notifications | Booking confirmation and reminder SMS to customers, plus a new-booking SMS to staff |
| Real photos & content | Swap the stock photos and sample text from the admin panel. No code needed |
| Google Business | Link the website and the "Book" button from the Google listing (rated 4.1 from 31 reviews) |

## 6. Talking points
- "Your customers can check and book a slot at 2 AM without calling you."
- "The AI can't quote a wrong price. It reads the same database the booking page uses."
- "Refund rules are shown before every booking, which means fewer disputes."
- "You control everything from your phone: prices, blocks, photos, policy."
