# Production deployment checklist

The application is technically production-capable, but a local development process is not an enterprise deployment. Complete every item below before handling real patient or commercial records.

- Configure the Compliance page with the legal shop identity, state, GSTIN, drug licences and registered pharmacist.
- Change every seeded or temporary password and remove secrets from copied configuration files.
- Run behind HTTPS and set `NODE_ENV=production`, `CLIENT_URL` to the exact HTTPS origin, and `VITE_API_URL` to the HTTPS API URL.
- Restrict PostgreSQL to the application host/private network; never publish port 5432 to the internet.
- Use a dedicated least-privilege database account and a unique, rotated password.
- Schedule encrypted daily backups, retain multiple generations off-device, and perform a restore drill into a separate database.
- Put the API behind a supervised service with automatic restart, centralized logs, uptime monitoring and disk-space alerts.
- Apply operating-system security updates, endpoint protection, full-disk encryption and automatic screen locking.
- Review Users and Audit Logs regularly; disable departed staff immediately.
- Have the pharmacy's licensing authority/tax professional verify state-specific record, invoice and retention requirements.

The Super Admin endpoint `GET /api/system/readiness` reports database and application-configuration readiness. Infrastructure controls such as HTTPS, off-site backups and monitoring must be verified independently.
