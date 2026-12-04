---
name: react-tailwind-ui
description: Builds accessible, production-grade React and Tailwind CSS UI components with clean visual hierarchy, responsive layouts, and zero generic boilerplate.
---

# React + Tailwind UI Standards

When creating or refactoring UI components:
- **Component Architecture:** Write functional TypeScript components with explicit prop interfaces. Keep components modular and composable.
- **Styling:** Use standard Tailwind utility classes. Avoid arbitrary pixel values (`w-[347px]`) unless matching a specific token; stick to Tailwind's spacing and typography scale.
- **Visual Hierarchy:** Establish contrast with font weight, size, and neutral surface layers (`bg-white`, `bg-slate-50`, subtle `border-slate-200`) rather than heavy drop shadows.
- **States & Feedback:** Always include `hover`, `focus-visible`, `disabled`, loading (skeleton/spinner), and empty states for interactive views.
- **Accessibility:** Use semantic HTML (`button`, `nav`, `main`, `dialog`), proper `aria-*` attributes, and keyboard navigation.
- **Icons & Primitives:** Prefer `lucide-react` for icons and headless primitives (Radix UI or Headless UI) for modals, dropdowns, and tabs.
