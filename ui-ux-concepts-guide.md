# System Prompt Addendum: UI/UX Design System Rules (From Kole Jain's \"Every UI/UX Concept Explained in Under 10 Minutes\")

This document compiles the core, actionable UI/UX design concepts from the video \"Every UI/UX Concept Explained in Under 10 Minutes\". It is structured as a developer-facing instruction manual and system prompt addendum. You can paste this directly into Claude Code, Cursor, or any developer assistant to ensure programmatic UI generations adhere to professional, mathematically consistent, and highly polished design systems rather than "vibe-coded" layouts.

---

## Part 1: Layout, Hierarchy, & The Spacing Engine

### 1. Visual Signifiers & Affordances
- **Rule of Intuitiveness**: A user must understand relationships, selected items, and inactive states immediately without written instructions. 
- **Containers as Groupers**: Surround related elements with a boundary or container (e.g., grouping "drinks and food" together to visually separate them from "dessert").
- **State Selection Signifiers**: Use active container outlines/backgrounds or highlighted active nav items to denote selection. 
- **Inactive Visuals**: Gray out inactive text and disable pointer events to signal that clicking will not trigger an action.
- **Affordance Clues**: Include explicit affordance signifiers such as:
  - Button press/active states
  - Focus state highlights on active nav items and text inputs
  - Hover states on clickable objects
  - Tooltips for complex controls

### 2. Scanning & Information Hierarchy
- **Contrast over Uniformity**: Do not display information in raw, uniform spreadsheets or grids. Establish logical order using **Size, Position, and Color**.
- **The Top-Heavy Rule**: Place the most important item at the very top, large and bold, to prevent it from blending in with subordinate metadata (like dates/times).
- **Scanning anchors**: Put high-value parameters (such as price) in the top-right corner, aligned and styled with a distinct accent color (e.g., blue) to draw the eye immediately.
- **Visual Substitutions**: Swap raw text for iconography and vectors where possible (e.g., using an icon-and-line sequence to show a path moving from Origin to Destination instead of writing "moving from A to B").
- **Core Hierarchy Principles**:
  - Keep the most critical content near the top.
  - Larger, more colorful elements indicate higher priority.
  - Utilize high-quality visual imagery/icons wherever possible to facilitate rapid scanning.

### 3. Spacing, Whitespace, & The 4-Point Grid System
- **Grid Realism**: A 12-column grid and strict 8px spacing rules are guidelines, not absolute laws. Custom landing pages frequently break column bounds. However, highly structured layouts (galleries, blogs, repeating feeds) must use responsive columns (e.g., **12 columns for desktop, 8 columns for tablet, 4 columns for mobile**).
- **Prioritize Whitespace**: Breathing room is far more critical than excessive grids. Give headings, descriptions, and CTAs distinct breathing room.
- **Flow Spacing**: Maintain a default spacing of **32px** between major independent sections or sequential block items in a stack.
- **Logical Grouping**: Reduce spacing between elements that naturally belong together (e.g., grouping a top-announcement banner closely with the H1 header, or an H1 header with its H2 subtext) to build a sub-hierarchy.
- **The 4-Point Grid**: Build all dimensions, margins, and padding on a **4-point grid (multiples of 4)**. This ensures mathematical alignment and consistency because layout values can always be divided cleanly in half (creating responsive symmetry).

---

## Part 2: Color, Typography, & Depth Systems

### 4. Advanced Typography Systems
- **Single Font Rule**: Limit your entire design to **one high-quality Sans-Serif font** (e.g., Inter, SF Pro, Roboto, Geist, or equivalent clean modern typefaces). 
- **The "Pro" Header Hack**: Larger H1/H2 header text often feels too loose out of the box. To instantly elevate large typography to a premium, professional standard:
  - Tighten the letter-spacing by **-2% to -3%**.
  - Drop the line-height down to **110% to 120%**.
- **Font Size Budgets**:
  - **Landing Pages & Marketing Sites**: Restrict the total typography scale to a maximum of **6 distinct font sizes** to maintain design cohesion across a wide visual range.
  - **Dashboards & SaaS Apps**: High information density requires a much smaller scale. **Shrink the maximum font size to 24px** to ensure dense dashboard cards and tables fit comfortably.

### 5. Color Systems & Semantic Meaning
- **Primary Scale Generation**: Start with exactly **one primary brand color**. Generate a cohesive palette by:
  - Lightening the primary brand color to create soft, subtle backgrounds.
  - Darkening the primary brand color to build matching, high-contrast text shades.
  - Scaling this spectrum to form a custom "color ramp" to style chips, badges, interactive states, and data charts.
- **Semantic Color Mapping**: Reserve colors for strict functional utility rather than simple decoration. Color must have purpose:
  - **Blue**: Trust & Informational cues
  - **Red**: Danger, Errors, or extreme Urgency
  - **Yellow**: Warnings & Cautionary states
  - **Green**: Success, Completions, & Active statuses

### 6. Designing Dark Mode Physics
- **Border Contrast Suppression**: In dark mode, standard light-mode borders are too high in contrast. **Lower the border contrast** to a subtle, dim outline that blends with the dark background.
- **Simulating Depth without Shadows**: Shadows are physically invisible in dark mode. To simulate depth and layered hierarchy:
  - Ensure **overlay cards are lighter than the background** (the closer an object is to the user, the more light it catches, meaning it must be styled with a slightly lighter background shade).
- **Saturation & Brightness Dimming**: Saturated, bright light-mode accent chips (like badges or labels) will glow blindingly on dark backgrounds. **Dim down both the saturation and brightness of accent chips**, and invert the text inside them (darker text inside a slightly dimmed background badge) to preserve legibility and contrast.
- **Hue Flexibility**: Avoid boring, flat grays or pure navy. Explore rich dark bases like deep purples, deep reds, or deep forest greens to give dark mode character.

### 7. Shadows & Depth (Light Mode)
- **Shadow Subtlety**: Strong shadows scream "amateur design." If a shadow is the first thing a user notices, it is incorrect.
- **The Smooth Shadow Formula**: Reduce the opacity of the shadow dramatically and **dial up the blur** to create a soft, natural diffusion.
- **Proportional Shadow Strength**: Scale shadow intensity based on structural elevation:
  - **Standard Cards**: Require very low, subtle shadows because they sit flat on the canvas.
  - **Popovers, Modals, & Flyouts**: Require much stronger, wider shadows because they sit physically above all other content.
- **Tactile Elements**: Use a combination of subtle outer shadows and delicate inner shadows to create a raised, physical, tactile feel for interactive buttons.

---

## Part 3: Sizing, Buttons, & Micro-Interactions

### 8. Icons & Button Engineering
- **The Icon Alignment Trick**: Avoid icons that are visually larger or smaller than their surrounding text. **Match the height/width of the icon exactly to the line-height of the text font** (e.g., if the text has a line-height of 24px, size your icons to 24px). Then, tighten the spacing between the icon and text to create a locked, cohesive unit.
- **Secondary CTA Ghost Buttons**: Use "ghost buttons" (buttons with no visible background border until a hover state is triggered) for secondary actions, especially when placed side-by-side with a solid primary CTA.
- **The Padding Ratio Rule**: When configuring button padding:
  - Set the horizontal padding to **exactly double** the vertical padding (e.g., `py-3 px-6` or `py-2 px-4`). This mathematical ratio creates balanced, professional proportions with or without icons.

### 9. State Transitions & Functional Feedback
- **The 4 Button States**: Every interactive button on a website must support a minimum of four distinct, visual state changes:
  1. **Default**: Static inactive view.
  2. **Hover**: Signaled when a user hovers, altering background saturation or brightness.
  3. **Active / Pressed**: Visually depresses or darkens slightly to confirm a mechanical click.
  4. **Disabled**: Grayed out with default cursor settings, indicating it cannot be clicked.
  5. *(Optional)* **Loading State**: Swaps text/icons with a clean loading spinner during asynchronous operations.
- **Critical Input Field States**: Inputs require rigorous feedback states to guide text entry:
  - **Focus State**: Clear, high-contrast border highlights (e.g., primary brand color outline) when active.
  - **Error State**: Displays a red border and a small, explicit error message below the field when validation fails.
  - **Warning State**: Highlights minor, non-blocking issues.
- **System Feedback loops**: Never let an action go unacknowledged.
  - Use loading spinners when fetching or saving data.
  - Display green success messages or chips when an action completes.
  - Implement subtle micro-animations during page scrolls or swipe gestures to confirm user physics.

### 10. Micro-Interactions & Overlay Physics
- **Elevated Micro-interactions**: Go beyond simple color-change hover states. Use dynamic, functional confirmation micro-interactions.
  - *Example (Copy Button)*: Instead of just hover and click states, triggering a copy action should slide up a small confirmation chip (e.g., "Copied to clipboard!") which then fades out. This turns a boring transaction into a tactile confirmation.
- **Image Overlays & Text Readability**: Placing text directly on top of images destroys readability. Fix this with precise overlay layers:
  - **Avoid**: Bland, flat, solid color or full-screen grey overlays which ruin the underlying image quality.
  - **Preferred**: Apply a **linear gradient** that smoothly transitions from transparent (revealing the image details) to a dark/solid, high-contrast background directly behind the text.
  - **Premium Polish**: Lay a **progressive blur** (glassmorphism/backdrop-filter) on top of the linear gradient to create a ultra-modern, frosted depth effect.
