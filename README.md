# GiftTogether

Mobile-first group gifting for India. Launch mode uses direct UPI: GiftTogether never holds money; a contribution stays pending until the room owner confirms it.

## Run locally

1. Copy `.env.example` to `.env.local` and add the Supabase URL and publishable key.
2. Run `npm install` and `npm run dev`.
3. Apply the migration in `supabase/migrations` to a Supabase project.

## Production requirements

Before accepting real payments, configure Supabase Auth redirects, CAPTCHA, RLS-tested Edge Functions, owner email/phone verification, secure storage policies, rate limits and an audit log. Get legal advice before enabling a gateway. Razorpay must remain disabled until a verified business, approved account, server-side order creation and signature-verified webhooks are ready.

## Data deletion

When an owner closes a room, `close_room(room_id)` stamps its close time. A daily database job permanently deletes the room, member list, needs, contributions, payment references and messages after seven days. This is irreversible.
