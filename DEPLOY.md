# Deploying the public demo on Vercel (free Hobby plan)

> This branch (`vercel-deploy`) is **not** part of the graded submission. The graded program is on `main`
> and runs on your own computer with `./run.sh`. This branch only adds a public "demo mode" and the files
> needed to host it. Nothing here is required for the class.

## What you get

The same Java program, running in a container on Vercel, with these extra protections that only switch on
when `PUBLIC_MODE=true` (set in the `Dockerfile`):

* every visitor's library, profile, votes and own community posts are **saved in the visitor's browser** (`localStorage`),
  not on the server: the page notices `"publicMode": true` in `/api/health` and keeps that data itself;
* **rate limits** per visitor, **cross-site request checks**, **security headers**;
* **nothing is saved to disk** on the server; it only holds the shared sample posts and fetches news and search results.

## Before you start

* A free Vercel account (you have one).
* Node.js 20 or newer on your computer (`node -v`). No Docker is needed: Vercel builds the image for you.

## Steps (macOS Terminal)

```bash
git clone -b vercel-deploy https://github.com/hrgang-hrushi/unprompted.git
cd unprompted
npm install -g vercel
vercel login
vercel link --yes            # creates a Vercel project named "unprompted"
vercel env add PORT production    # when asked for the value, type: 8080
vercel --prod --yes          # builds the Dockerfile on Vercel and deploys
```

Vercel prints the address (like `https://unprompted-xxxx.vercel.app`). Open it.

Why `PORT`: Vercel sends traffic to port 80 unless a `PORT` environment variable says otherwise, and our
server listens on 8080 inside the container.

## Things to know (beta feature)

Vercel's container support is in **beta**, so things can change. From Vercel's docs:

* the container **scales down after 5 minutes without traffic** (the first visit afterward waits while Java starts);
* Hobby plan functions have a **5-minute maximum duration**; we have **not tested** whether the container stays up
  for the full time between requests, so check it after deploying;
* responses are limited to 4.5 MB (our API replies are far smaller).

## Known limitations on Vercel

* Vercel **scales the container out** and cannot pin a visitor to one instance, so the **rate limits are per instance**
  (a determined visitor can exceed them). This is why the visitor's own data lives in the browser instead of in
  server memory: instances share nothing.
* **Data lives in the browser only:** clearing site data, a private window, or another browser/device starts fresh,
  and posts written by one visitor are never shown to others.
* The **first request after 5 idle minutes is slow** (the container scaled down and Java has to start).

## If something goes wrong

* **Build fails:** run `vercel logs` or open the deployment in the Vercel dashboard and read the build log.
* **Page loads but API calls fail with 502/504:** the `PORT` variable is probably missing; run
  `vercel env ls` and make sure `PORT` is `8080`, then `vercel --prod --yes` again.
* **Everyone seems rate limited at once:** Vercel did not send the visitor-IP header, so all visitors share one
  limit. The code reads `x-vercel-forwarded-for` (`CLIENT_IP_HEADER` in the `Dockerfile`); tell your teammate
  to check the response headers in the browser's Network tab.

## Taking it down

```bash
vercel remove unprompted --yes
```
