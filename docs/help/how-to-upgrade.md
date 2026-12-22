# How to upgrade

Upgrade Hero and its default Chrome together:

```bash
pnpm add @stag-org/hero@latest
pnpm update '@stag-org/*' --latest
```

Install every `@stag-org` package your project uses at the same version: a client and a Core of different releases may not work together.

Before upgrading across releases, read [MIGRATING.md](https://github.com/Stag-Org/hero/blob/main/MIGRATING.md). Its upgrade checklist lists what a project usually has to change, and each breaking change says which release it came in and how to keep the old behaviour. Moving from `@ulixee/hero` is covered there too.

### Problems after upgrading

If you have problems after upgrading, [let us know](https://github.com/Stag-Org/hero/issues).
