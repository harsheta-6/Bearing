# Bearing mobile threat model

| Scenario | Current controls | Verification still needed |
| --- | --- | --- |
| Lost or locked phone | SQLCipher vault with a random key, passphrase wrapping, optional authenticated key storage, and configurable background locking. | Inspect the actual database and journal on both platforms. Verify availability and lock behavior across device restart and biometric enrollment changes. |
| Shared phone or app switcher | Native screen-capture prevention and iOS app-switcher protection. The app covers the private view on inactive transitions and locks on background. | Confirm screen recordings, screenshots, and recent-app thumbnails on physical devices. |
| Malicious import or backup | Size limits, authenticated encryption, profile and record validation, and transactional restore. One prior encrypted snapshot supports rollback. | Fuzz file adapters on both platforms and interrupt restore and erasure on a disposable device. |
| Network and SDK behavior | Local matching, disabled updates and Android backup, release overlay for network permission removal, and source-only test checks. | Inspect the merged signed manifest and monitor cold launch, logging, backup, and other flows. Review the final iOS archive and dependency privacy declarations. |
| Access while unlocked | Manual lock, background locking, and explicit confirmation for vault erasure and sharing. | Check keyboard, device lock, and timing races on native builds. OS or process compromise and physical observation remain outside these controls. |
| Exports and residual data | Backups use a separate passphrase. PDF sharing requires confirmation. Erasure deletes the local database and key-store entries. | Verify cache cleanup after interruption and underlying platform retention. Exported copies remain with the chosen destination. Deleting a database does not establish a guarantee of flash-media erasure. |

Independent security review has not been performed. Use fictional records until that review is complete.
