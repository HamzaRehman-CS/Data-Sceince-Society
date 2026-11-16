# Persistent website documentation requirement

The user requires a complete, data-free reconstruction prompt for the entire website, including public pages, community roles, login, the private admin portal, workflows, database/storage, synchronization and deployment structure.

- Canonical project file: `docs/prompt.website.txt`.
- User-visible copy: `C:\Users\ztech.pk\OneDrive - Higher Education Commission\Desktop\prompt.website.txt`. Resolve the current Windows Desktop with `[Environment]::GetFolderPath('Desktop')` if it has moved; preserve the filename.
- Whenever implementing a user-requested change to this project, update the canonical prompt to match the final implemented website and synchronize the Desktop copy before reporting completion. This applies to layout, pages, features, roles, forms, permissions, authentication, administration, APIs, storage and deployment behavior.
- Keep the prompt self-contained and usable as instructions to rebuild the whole website. Revise the relevant sections; remove stale instructions. Preserve all unaffected functionality in the specification.
- Include structure, behavior, field definitions, configuration variable names and validation requirements. Exclude real users, profiles, application answers, records, actual credentials/tokens, private URLs, database connection strings and private file contents. Do not invent features or automatic capabilities that are not implemented.
- Verify the canonical and Desktop files match. If Desktop access is blocked, retain the updated canonical copy and clearly report the unsynchronized Desktop copy; do not claim synchronization succeeded.
- Desktop synchronization is explicitly requested by the user. Follow the execution environment's permissions if elevation is needed. This instruction does not authorize unrelated writes, secret disclosure, account mutations, GitHub pushes or deployment.
