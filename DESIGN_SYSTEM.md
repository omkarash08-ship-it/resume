# ResumeCraft design system

The available Stitch overview guides screen structure, including the shared authentication layout and desktop editor split. The later aubergine-and-coral hero mockup sets the landing page visual direction. Exact tokens, spacing, and component measurements below are implementation choices based on those references. An editable Stitch export was unavailable for verification.

## Color

| Token | Value | Use |
|---|---|---|
| Aubergine | `#21152A` | Landing backdrop, primary app text, text on coral |
| Coral | `#FF705B` | Hero panel, primary buttons, selected accents with dark text |
| Warm white | `#FFF8F2` | App workspace and light text on the hero |
| Paper | `#FFFFFF` | Forms, cards, and resume paper |
| Muted ink | `#62566A` | Helper text, dates, and secondary content on light surfaces |
| Divider | `#D8CFD9` | Decorative separators and subtle surface edges |
| Control border | `#89788D` | Boundaries for fields and other controls |
| Error | `#B42318` | Field errors and destructive actions on light surfaces |
| Success | `#176448` | Saved status on light surfaces |

## Typography and spacing

- **Landing headline and wordmark:** Bricolage Grotesque, with a sans-serif fallback. Aim for 72–80 px on a wide hero and 40–48 px on a narrow screen. Let the headline wrap naturally.
- **Application UI:** Inter, with a system sans-serif fallback. Use 16 px for body text, 14 px for labels and secondary information, and 24–32 px for screen headings.
- **Resume:** A readable document typeface available to both renderers. Use a modest scale and restrained section dividers. Keep the Classic PDF in dark text on white A4 paper.
- **Spacing:** Use a 4 px base and favor 8, 12, 16, 24, 32, 48, and 64 px. Start with 16 px page padding on mobile and 32 px on desktop. Use 8–12 px radii for controls and cards. Reserve pronounced shadows for the sample paper.

## Components and screens

| Surface | Pattern |
|---|---|
| Landing | Wordmark, **Log in**, **Create a resume**, short headline and supporting copy, and **See a sample**. Show one realistic student resume on a coral panel. The sample is public and uses fictional data. |
| Auth | Shared form for login and registration with visible Email and Password labels, progress and error text, and a **Check your email** state when required. |
| Dashboard | **My resumes**, a visible **New resume** action, and cards showing title, update date, and Edit/Delete. Cover loading, empty, and retry states. |
| Editor | Internal resume title, status, **Save draft**, and **Download PDF**. Use collapsible sections and shared add/remove controls. Place the template selector with the preview. |
| Templates | Classic is single-column and ships in P0. Modern uses a compact skills sidebar and ships in P1. Both use the same content. |
| Dialogs | Name the affected resume in the delete dialog. Offer **Cancel** and **Delete resume**. Offer **Keep editing** and **Discard changes** for unsaved navigation. Restore focus after dismissal. |
| Feedback | Pair saving, saved, unsaved, error, and PDF-preparation states with text. Put validation next to the relevant field and focus the first invalid field on export. |

## Responsive behavior and accessibility

- At desktop sizes, show hero copy beside the sample and form fields beside the live editor preview. Keep actions within easy reach and avoid stretching text across the full screen.
- Below the tablet breakpoint, stack the hero with its actions before the sample. Switch the editor to **Edit** and **Preview** tabs. Keep Save draft and Download PDF reachable without covering fields or errors.
- Check the complete workflow at 360 px and 1280 px. Fit the document preview within the viewport and let long resume content continue onto additional pages.
- Use semantic headings, visible labels, a logical keyboard order, descriptive names for icon controls, and a visible focus ring that contrasts with its surface. Aim for 44 px mobile action targets.
- Ensure readable contrast, use text alongside status color, and announce important status changes without moving focus. Omit empty sections from the resume preview and PDF.
