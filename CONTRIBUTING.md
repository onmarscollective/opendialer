# Contributing to Open Dialer

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## How

1. Open an issue first for anything bigger than a small fix, so we agree on the approach before you build it.
2. Keep changes small and focused. Run `npx tsc --noEmit -p .` and `npm run build` before you send them.
3. Add yourself to [CONTRIBUTORS.md](CONTRIBUTORS.md) in your first pull request.

## Releasing (maintainer)

Each pull request must update the application version in both `package.json` and the root package entries in `package-lock.json`. Increase the patch version for a small fix, and increase the minor version (resetting patch to zero) for a significant feature or substantial fix. Record user-facing changes in `CHANGELOG.md`. Coordinate concurrent pull requests against the latest version on `main` before merging.

Merge changes through a pull request, never a direct commit to `main`. A version bump does not by itself publish a release. When publishing a release, tag the merged commit with the matching version (for example `v2.3.0`); GitHub builds `OpenDialerSetup.exe` for the release. Update the README release badge when the release is published.

## Contributor agreement

Open Dialer is offered under the AGPL-3.0 (see [NOTICE.md](NOTICE.md)) and, separately, under commercial licenses
(see [COMMERCIAL.md](COMMERCIAL.md)). So that both can include your work, every pull request needs this agreement.
Saying "I agree to the contributor agreement in CONTRIBUTING.md" in your first pull request is enough.

> I wrote this contribution myself or have the right to submit it. I keep the copyright in it, and I grant
> Yoga Bayu Savira a perpetual, worldwide, non-exclusive, royalty-free, irrevocable license to use, copy, change and
> distribute it, and to license it to others under any terms, including the AGPL-3.0 and commercial licenses.
> I understand that my contribution and my name in CONTRIBUTORS.md are public.
