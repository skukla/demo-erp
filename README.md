# Demo ERP

A small ERP for demos, built as an Adobe App Builder app. It has products, customers, price lists, sales orders,
deliveries, invoices, returns and payments, and its own screen. It knows nothing about Adobe Commerce.

Demo Builder installs and deploys it for a project, fills it from the store, and opens its screen. The
[Commerce ERP Integration](https://github.com/skukla/commerce-erp-integration) connects it to Commerce.

To work on it, install its packages and deploy it to your own App Builder workspace:

```bash
npm install
npm run deploy
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
