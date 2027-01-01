# Security and privacy

This preview is intended for one trusted local user. It stores personal material in the browser and can export unencrypted JSON. Do not expose the loopback helper through a tunnel, public proxy or shared web server. The helper offers no user authentication.

## Reporting privately

Use the repository's private vulnerability reporting channel if enabled. If unavailable, request a private contact from the maintainer without disclosing details in a public issue. Include a commit ID, browser and OS versions, a minimal synthetic reproduction and the observed effect. Never send real media, credentials, location history, raw vectors or private notebook files. No support response time or long-term release branch has been established.

## Data boundaries

- The direct demo skips notebook storage and model access. The ordinary notebook uses the browser profile and origin. Anyone with access to that profile may be able to read it.
- Attachments live with their events or drafts. Deleting a version removes the corresponding stored record and linked drafts. Close or refresh other tabs and manage external copies separately. Browser eviction and disk cleanup are outside app control.
- Optional local model support depends on the system running it. Do not enable it unless you trust the provider and have verified its offline configuration. Vectors are sensitive metadata.
- Import only your own trusted backups. Validation detects structural errors and ID conflicts. It cannot authenticate authorship or ensure that every attachment is decodable.
- The capture bridge matches the application, origin, request, context and time window. The host must also verify the loaded document and isolate permissions by app.
