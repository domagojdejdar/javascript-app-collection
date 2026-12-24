# Secret Santa

## Cookies

`src/shared/cookies.ts` lists every cookie and every value kept in the browser (localStorage, sessionStorage). The cookie policy page is made from it.

Whenever one is added, removed, renamed, or gets another purpose or duration, in the same commit:

1. Change `COOKIES` in `src/shared/cookies.ts`.
2. Change the texts under `cookies` in `src/i18n/en.ts`, `de.ts` and `hr.ts`: the purposes, and the banner and policy if they are no longer true.
3. Set `POLICY_CHANGED` to today. Everyone is asked again.
4. Run the tests, and put the new date and fingerprint into `tests/unit/cookie-list.test.ts`.

This includes cookies set by other companies' scripts. The tests cannot see those.

### Adding statistics or marketing

- Give its entries the category `statistics` or `marketing`. The banner then offers that choice by itself.
- Load its script only inside `Alpine.store('consent').whenAllowed('statistics', () => …)`, never from the HTML.
- Refusing must not turn off any feature. Signing in depends on the necessary cookies only.
- Never send the value of `myDrawResult`. It contains a match.
- Mention the company that gets the data in the policy texts.
