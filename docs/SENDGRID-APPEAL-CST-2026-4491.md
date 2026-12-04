# SendGrid appeal — CST-2026-4491

**Restriction:** Marketing sending paused · CAN-SPAM non-compliance  
**Effective:** Dec 2, 2026 · 14:20 UTC (9:20 AM ET)  
**Appeal window:** 30 days from effective date  

Paste the text below into the SendGrid dashboard appeal form for reference **CST-2026-4491**.

---

## Suggested appeal text

We acknowledge the CAN-SPAM finding that led to marketing sends being paused on this account (CST-2026-4491).

**Root cause**  
Automated commercial/digest messages (product alerts and scheduled digests) were sent without a valid physical postal address in the body and without a working unsubscribe mechanism / `List-Unsubscribe` headers.

**Corrective actions completed**  
1. Every outbound message now includes our legal entity name and physical mailing address in the footer.  
2. Every outbound message includes a clear unsubscribe link and RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post` headers.  
3. Commercial recipients who unsubscribe are suppressed from further marketing/digest sends.  
4. Plain-language “unsubscribe” replies are honored and recorded.  
5. UI copy that implied third-party emails needed no opt-in was removed; we only send to expected recipients.

**Sender identity now used on mail**  
- Legal name: Jersey Technology Partners LLC  
- Physical address: 44 Milltown Rd., 2nd Floor, East Brunswick, NJ 08816, USA  
- Public unsubscribe base: https://webhook.lobstermoltys.com/api/email/unsubscribe  

Transactional replies continue to serve account relationship traffic. Marketing/digest traffic will resume only with the compliant templates above.

We request restoration of marketing sending on this account.

---

## Checklist before you submit

- [ ] Render (or local) backend redeployed with the CAN-SPAM code from `main`
- [ ] `COMPANY_LEGAL_NAME` / `COMPANY_PHYSICAL_ADDRESS` / `EMAIL_UNSUBSCRIBE_BASE_URL` set (also baked into `render.yaml`)
- [ ] `GET https://webhook.lobstermoltys.com/api/email/compliance` returns `physicalAddressConfigured: true`
- [ ] Send yourself one test commercial digest and confirm footer + unsubscribe link
- [ ] Submit appeal in SendGrid → account restrictions / compliance for **CST-2026-4491**
