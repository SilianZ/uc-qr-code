# uc-qr-code

QR Code Studio turns an HTTP(S) URL into a guide for a hand-drawn QR code, then checks whether the result scans and offers image and video exports.

[Website](https://brand-new-qr-code.silia.dev) · [GitHub repository](https://github.com/SilianZ/uc-qr-code) · [Brand New Series index](https://github.com/SilianZ/uc-index)

## Run locally

With Node.js 20.9+ and pnpm, run these commands from this project's root:

```bash
pnpm install
pnpm dev
```

Open <http://localhost:3000>. Run `pnpm build` for a production build.

# Next.js template

This project was created with Next.js and shadcn/ui.

## Adding components

To add a component to your app, run the following command (using Button as an example):

```bash
pnpm dlx shadcn@latest add button
```

This places UI components in `components/ui`.

## Using components

Import installed components as follows:

```tsx
import { Button } from "@/components/ui/button";
```
