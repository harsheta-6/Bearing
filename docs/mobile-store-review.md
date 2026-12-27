# Bearing mobile store review packet

**Status** Candidate for internal evaluation. Store submission requires a signed build, device evidence, and the outstanding reviews below.

## Listing draft

**Name** Bearing

**Short description** Track periods and symptoms privately and explore source-linked education.

**Full description**

Bearing helps you record period dates, flow, symptoms, sleep, and everyday check-ins. Review cycle history, correct entries, and explore source-linked food, movement, and wellbeing reading. Records stay in a passphrase-protected device vault. Biometric unlock is optional on supported devices. You can share an encrypted backup or choose to share a PDF summary.

Bearing is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. It is intended for education and personal record keeping. Consult a qualified healthcare professional for medical advice. This release candidate is for fictional testing pending independent security and clinical review.

## Reviewer access

1. Launch Bearing and create a vault with a temporary passphrase of at least 12 characters. Skip biometric setup if the device has no enrollment.
2. Accept the onboarding introduction, enter a fictional adult birth month and year, then use **Skip the rest** and **Create profile**. Save a period start and a check-in with fictional data in **Today**.
3. Open **History** and edit the entry. In **This week**, open **Why this?** and check the source label. Food and movement planners are labeled fictional previews.
4. Lock and unlock the vault, then check the data remains. Under **Profile → Privacy and security**, open **Privacy and intended use**. **Erase local vault** is available after unlock.

## Console preparation

| Area | Evidence to provide |
| --- | --- |
| App Store Connect | Public privacy-policy URL, app privacy responses, support information, age rating, version, screenshots with fictional data, reviewer access instructions, and a review of export-compliance answers for the encryption used. Verify privacy manifests and required-reason API declarations in the final archive, including SDK manifests. |
| Play Console | Health apps declaration covering period and symptom tracking and education, Data safety responses, public privacy-policy URL, age rating, target audience, screenshots with fictional data, and reviewer access instructions. Verify permissions on the signed release artifact. |
| Both stores | Confirm developer identity, support contact, intended jurisdictions, permitted audience, and final listing claims. Obtain regulatory advice on classification where needed. |

Use the [privacy policy draft](mobile-privacy-policy.md) as the starting text. Fill in the operator details and publish the policy at a public URL before submission. The console disclosures must reflect the actual release dependency tree, platform behavior, and user-directed file handoffs. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Apple app privacy details](https://developer.apple.com/app-store/app-privacy-details/) · [Google Play health declaration](https://support.google.com/googleplay/android-developer/answer/14738291) · [Google Play Data safety and user data](https://support.google.com/googleplay/android-developer/answer/10144311)

The internal mobile build accepts fictional profiles starting at age 10. Before distributing it to under-13s, confirm the intended jurisdictions and audience, obtain qualified privacy and clinical review, and verify store requirements for children and mixed audiences. Include the birth-date fields, outbound source links, and user-directed file exports in that assessment. [FTC COPPA guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) · [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play Families Policies](https://support.google.com/googleplay/android-developer/answer/9893335)

## Release verification

| Check | Procedure and acceptance |
| --- | --- |
| Android release manifest | Run `apkanalyzer manifest print app-release.apk` and save the output as UTF-8 XML. Run `python -m scripts.check_mobile_manifest path/to/manifest.xml`. The checker requires a non-debuggable build with Android backup and cleartext traffic disabled and checks the forbidden permission list. Repeat using the APK built from the exact release AAB. |
| Offline release behavior | Install the signed Android and iOS builds with fresh local data. In airplane mode, unlock, save and edit logs, match readings, and test local backup and restore. Check that the app performs no app-initiated outbound connections when observing it on a network. External evidence links use the system browser. |
| Accessibility | On a small Android screen and an iPhone, test TalkBack and VoiceOver, enlarged text up to 200%, reduced motion, and keyboard navigation. Verify reading order, visible focus, selected and expanded states, error announcements, and that controls remain readable and tappable. |
| Security | Verify ciphertext on disk, lock on background and idle, snapshot and screenshot protection, biometric fallback after enrollment changes, wrong passphrase delay, tampered-backup rejection, rollback and erasure. Complete an independent review before using real data. |
| Usability | Invite five new participants using fictional records. Check whether at least four can explain Today, History, and This week after seeing each screen for five seconds. Observe messy note review, gap resolution, and how each participant explains a match. |

The automated contrast checks, mocked offline workflow, manifest checker, and vault tests run locally and in CI. They establish software behavior for the exercised cases. The signed device matrix, external security review, participant sessions, clinical sign-off, and store submission remain open. [Threat model](mobile-threat-model.md) · [Clinical review](wave1-review.md)
