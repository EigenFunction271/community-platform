# Visual styles

The first setup step separates the site's visual style from its community structure. Choose a cover, then choose Meetup and Show & Tell or Build group. The structure sets initial modules and questions. Changing the cover preserves those choices.

The six bundled styles are Highlands, Volcanic coast, Rainforest, Studio, After hours, and Field notes. A style sets the community cover and a suggested accent colour. After hours also gives the community home a dark background. Field notes uses warm paper colours. You can change the accent in Your community after choosing a style.

The live preview shows the current choice. Draft and published styles follow the same revision and publication rules as other settings. Old settings without an appearance value remain valid and use Studio. New communities start with Highlands.

Images are generated examples, not photographs of named real locations or evidence of community activity. The optimized WebP files ship in `apps/web/public/images/`. The app does not call an image service, send member data, or require an image API key. No external image URLs are accepted by this setting.

To add a bundled style to your fork, add its local image in `apps/web/public/images/` and its metadata in `packages/core/src/appearance.ts`. Extend the core validator and Supabase validator through a new migration. Keep the bundled IDs aligned. Run the settings, SQL, and browser checks.

See [image provenance](image-provenance.md) for the generation prompts. The bundled assets are distributed with this repository under its MIT license.
