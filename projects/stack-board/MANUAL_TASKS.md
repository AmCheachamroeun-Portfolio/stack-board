# Remaining manual actions

## Hosted verification

1. Review the verification report and local changes. In the hosted Supabase migration ledger, compare the deployed versions with the repository and review the correction procedure in the existing deployment guide. Apply pending migrations only through your authorized release workflow. Confirm the deployed app’s commit in Vercel after you choose to commit and deploy.
2. Through the live Vercel app, sign in with a controlled test account and verify Google OAuth if configured, including return to a protected route. Verify email/password confirmation, reset and session expiry with an address you control. Keep checks in a dedicated test workspace and use your normal release verification process.
3. Use two controlled accounts in that workspace to confirm a Kanban move, comment or assignment appears across sessions and stays correct after reload. Verify a restricted project remains inaccessible to a nonmember. Confirm a discarded or rejected write returns the initiating tab to the saved state.
4. In that workspace, upload a harmless small file through the UI, confirm it is verified and opens for an authorized member and test access from an unrelated account. Verify configured Resend delivery through a controlled invitation and the scheduled maintenance logs. Confirm one reminder, recurrence and due-date automation run as intended.
5. Review the live views at 1440 × 900 and on a 390 × 844 phone or emulator. Check dashboard and project navigation, task controls, Timeline, Calendar, Analytics, Time, Workload, dark theme and Khmer fonts. Check Safari and a real touch device separately from desktop Chromium.

- [StackBoard live app](https://stack-board.vercel.app/)
- [Existing deployment and migration guide](../../docs/DEPLOYMENT.md)
- [Technical verification and test counts](VERIFICATION_REPORT.md)

## Publish the portfolio assets

1. Review the selected local cover, video, diagrams and screenshots. Upload the completed assets using the [Cloudinary inventory](CLOUDINARY_ASSETS.md). Use the optimized screenshot WebPs for delivery and keep the PNG originals.
2. Populate the actual Cloudinary URLs and upload statuses in the manifest after verifying each remote asset. Keep the cover bundled locally.
3. Add the slug, project copy, screenshots, video and diagrams in your portfolio using the [integration handover](PORTFOLIO_HANDOVER.md). Check image, video and interactive gallery behavior in a portfolio preview.

The [capture plan](sources/demo/stack-board-capture-plan.json) records routes, names and visible states for every screenshot. Use the [Studio North guide](sources/demo/README.md) if you choose to rebuild or refresh the dataset. Desktop captures use 1440 × 900 CSS pixels at 2×. Mobile captures use 390 × 844 at 2×. The plan uses light theme and English, with explicit exceptions for desktop 24 and mobile 06.
