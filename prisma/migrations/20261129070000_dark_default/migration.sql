-- Dark is the site's default look for first-time visitors (requested by the client).
-- Resets the saved first-visit theme to dark; Caitly can still change it in Settings,
-- and visitors who picked a look themselves keep their choice.
UPDATE "SiteSettings" SET "defaultTheme" = 'dark' WHERE "defaultTheme" <> 'dark';
