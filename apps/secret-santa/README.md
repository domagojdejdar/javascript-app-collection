# 🎅 Secret Santa - Gift Exchange Manager

A modern Secret Santa enrollment and assignment application built with **AlpineJS**, **TypeScript**, and **Tailwind CSS**.

There is also a **full version** with sign-in, online lists and emails. It runs on Cloudflare's free plan: see [CLOUDFLARE_SETUP.md](CLOUDFLARE_SETUP.md).

## ✨ Features

- 🏷️ **Named Draws** - Name each draw, and every redraw gets a new version number
- 👥 **Participant Management** - Add and remove participants, including names with accents
- 🎄 **Group Creation** - Create exclusion groups (e.g., couples, family members who shouldn't draw each other)
- 🎁 **Smart Assignment Generation** - Always finds a valid draw if the groups allow one
- 🔒 **Name Verification** - Requires name verification before revealing assignments
- ⏱️ **Timed Reveal** - Shows receiver name for 5 seconds, starting once it is visible
- 💾 **History Tracking** - Saves people, groups and the last 5 draws in the browser
- 🧶 **Eight Themes** - From a knitted jumper to straw stars, in English, German and Croatian
- 🍪 **Cookie Policy and Privacy Notice** - Say exactly what is kept, and where
- 📱 **Responsive Design** - Works seamlessly on mobile, tablet, and desktop
- ♿ **Accessible** - WCAG 2.1 AA compliant

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm/pnpm

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## 🧪 Testing

```bash
# Run tests
npm test

# Run tests with UI
npm run test:ui

# Run tests with coverage
npm run test:coverage
```

## 🔧 Development

```bash
# Lint code
npm run lint

# Fix linting issues
npm run lint:fix

# Format code with Prettier
npm run format
```

## 📁 Project Structure

```
apps/secret-santa/
├── src/
│   ├── components/          # Alpine components
│   ├── stores/              # Alpine stores (state management)
│   ├── utils/               # Helper functions
│   ├── types/               # TypeScript type definitions
│   ├── styles/              # CSS styles
│   └── main.ts              # Application entry point
├── tests/
│   ├── unit/                # Unit tests
│   └── integration/         # Integration tests
├── public/                  # Static assets
└── index.html               # Main HTML file
```

## 🧶 Themes and addresses

Every language and theme has its own address: `/<language>/<theme>/`, for example `/de/gingerbread/`. The build makes a real page for each, so the right look is there from the first moment. The page behind the button in the emails works the same way: its address decides the language, and its language picker changes the address.

A theme changes colours, lettering and pictures, never wording or features. To add one:

1. Add its name to `THEMES` in `src/shared/themes.ts`. The first one is the default.
2. Create `src/themes/<name>.css`. Start from a copy of another theme. Its pictures go into `src/themes/art/`, and its fonts are installed with npm, never loaded from another website.
3. Create `match/themes/<name>.css`, which shows how the match is revealed.
4. Add its colours to `src/styles/swatches.css` and its title to the three files in `src/i18n/`.
5. Run `npm test`. It checks that nothing is missing and that all text is readable on its background.

Do not rename a theme once emails were sent with it. Their links would still work, but in the default look.

## 🎯 Usage

1. **Add Participants** - Enter names of people participating in Secret Santa
2. **Create Groups (Optional)** - Group people who shouldn't draw each other
3. **Generate Assignments** - Click generate to create Secret Santa assignments
4. **View Assignments** - Each giver can verify their name to see their receiver
5. **Access History** - View or reload previously generated assignments

## 🛠️ Tech Stack

- **Framework**: AlpineJS 3.x
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Build Tool**: Vite
- **Testing**: Vitest + Testing Library
- **Linting**: ESLint + Prettier

## 📋 Implementation Status

✅ Stage 1: Project Setup & Configuration - **COMPLETE**
⏳ Stage 2: Core Types & Data Models - Pending
⏳ Stage 3: Utility Functions & Business Logic - Pending
⏳ Stage 4: Alpine Stores - Pending
⏳ Stage 5: UI Components - Input & Management - Pending
⏳ Stage 6: UI Components - Assignment Generation & Viewing - Pending
⏳ Stage 7: Integration & Polish - Pending
⏳ Stage 8: Testing & Documentation - Pending

See [PLAN.md](./PLAN.md) for detailed implementation plan.

## 📝 License

This project is part of the javascript-app-collection repository.

## 🤝 Contributing

This is a personal learning project. Feel free to fork and adapt for your own use!

---

Made with ❤️ for spreading holiday cheer
