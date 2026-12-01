# WedPlan — Wedding Planning Platform (Server)

Backend REST API for **WedPlan**, built with Express.js, MongoDB, Better Auth, JWT verification middleware, and Stripe Checkout Webhooks.

## Live & Repository Links

- **Live Website:** `<YOUR_LIVE_SITE_URL>`
- **Live Server API:** `<YOUR_LIVE_SERVER_URL>`
- **Server Repository:** `<YOUR_SERVER_REPO_URL>`
- **Client Repository:** `<YOUR_CLIENT_REPO_URL>`

## Important Features

- **Better Auth & JWT Verification:** Credential and Google OAuth authentication paired with Express JWT verification middleware that rejects missing, invalid, or expired tokens (`401`/`403`).
- **Server-Side Role & Ownership Guards:** Dedicated role middleware (`admin`, `vendor`, `customer`), blocked-user enforcement, and resource ownership checks on all protected routes.
- **Wedding Services API:** Full CRUD operations, admin moderation workflow (`Pending` -> `Approved`/`Rejected`), Free plan limit enforcement (maximum 3 active services), search by name, category/location filtering, and ascending/descending price sorting.
- **Booking Request System:** Prevents self-booking and duplicate active requests for the same service and event date; enforces one-time vendor accept/reject actions and customer pending-only cancellations.
- **Stripe Checkout & Verified Webhooks:** Creates Stripe Checkout sessions for Vendor Premium upgrades and activates Premium status & transaction logs only after verifying Stripe webhook signatures.
- **Admin Management APIs:** Platform analytics, user search/filter/block/unblock, service status moderation, and immutable transaction records.

## Technology Stack

- **Runtime & Framework:** Node.js, Express.js, TypeScript
- **Database:** MongoDB Atlas & Mongoose
- **Authentication:** Better Auth & JWT
- **Payments:** Stripe Checkout & Stripe Webhooks
- **Security:** CORS, dotenv, server-side input validation

## Environment Variables

Create a `.env` file in the root directory of `wedplan-server` (never commit `.env` to GitHub):

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
CLIENT_URL=http://localhost:3000
BETTER_AUTH_SECRET=your_better_auth_secret
BETTER_AUTH_URL=http://localhost:5000
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
STRIPE_SECRET_KEY=your_stripe_test_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
```

## Installation Instructions

1. Clone the server repository:
   ```bash
   git clone <YOUR_SERVER_REPO_URL>
   cd wedplan-server
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create the `.env` file using the template above.

## How to Run the Project Locally

1. Start the development server:
   ```bash
   npm run dev
   ```
2. Build and start for production:
   ```bash
   npm run build
   npm start
   ```
3. The server will run at `http://localhost:5000`.