# payments-demo

Small sample project for the Bobi demo: a shopping cart with total price, discounts and shipping costs.

- `src/checkout.ts` – total price and discounts (contains a bug that the tests find)
- `src/rules.ts` – shipping costs (deliberately convoluted, good for code tips)
- `test/checkout.test.ts` – tests (`bun test`)
- `mainframe/` – COBOL example (payroll) with copybook and JCL
- `secrets/` – made-up “credentials”; listed in `.bobiignore`, Bobi never gets to see them
