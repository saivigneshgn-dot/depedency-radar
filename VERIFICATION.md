# Verification results

## Current account-enabled version

- All 25 Python tests passed, including integration against a temporary PostgreSQL 17 instance and the 8-character password boundary test.
- Account tests cover registration, duplicate emails, sign-in, sign-out, workspace isolation, expired and single-use reset links, session revocation, and cross-origin request rejection.
- Email delivery was tested with a mocked SMTP server. Real email delivery requires your SMTP configuration.
- The React production build passed.
- The home, signup, sign-in and forgot-password pages were reviewed in an isolated local preview.
- The temporary database and preview server were stopped after testing.

## Docker verification

The account-enabled version passed 25 tests in the user's Docker Desktop session after the 8-character minimum change. Both images built, the API and web services started, PostgreSQL was healthy, and the verification script reported success.

Back up existing data, then run `./verify-docker.ps1` from PowerShell in the project directory with Docker Desktop running. The script builds the images, starts the services and runs the tests against PostgreSQL.

Existing projects remain unassigned after the account migration. Follow the explicit legacy assignment instructions in the README to make them visible to an account.
