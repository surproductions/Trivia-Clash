# App Store submission kit

Nothing here has been submitted. This is prepared material only.

## Listing

**Name:** Beat the Clock Trivia
**Subtitle (30 chars):** 10 seconds. No lookups.
**Category:** Games › Trivia (secondary: Games › Family)
**Price:** Free, no in-app purchases, no ads

**Promotional text:** Ten seconds. No lookups. Gather your friends for fast trivia: solo, free-for-all or team battle.

**Description:**

> Beat the Clock Trivia is a fast, fair trivia game for the whole room. Every question gives you 10 seconds, which is too quick to look anything up. Answer fast for bonus points, build streaks, and climb the live leaderboard.
>
> PLAY YOUR WAY
> • Solo: 10, 20 or 30-question runs to beat your best score, fully offline
> • Free-for-All: host a room and friends join from their own phones with a 5-letter code
> • Team Battle: split into up to four teams; team scores are averaged so uneven teams stay fair
>
> 10,000 ORIGINAL QUESTIONS
> General knowledge, science, history, geography, sports, movies & TV, music, video games, technology, food, art & literature, animals, space, mythology, pop culture, and maths & logic. Pick categories and a level from Easy to Expert, or hit Surprise Me.
>
> FAIR BY DESIGN
> • Strict 10-second timer kept by the host's phone
> • Everyone sees the answers in a different order
> • First answer is final; results reveal together
> • Explanations and sources after every question
>
> PLAY ANYWHERE
> • Nearby: friends in the same room join over Wi-Fi or Bluetooth, no internet needed
> • Online: friends anywhere join from the app or from the website in a browser, in the same game
>
> No accounts. No ads. No tracking.

**Keywords (100 chars):** `trivia,quiz,party,pub quiz,game night,family,friends,multiplayer,teams,general knowledge,brain`


## Privacy

**Privacy Policy URL:** https://trivia-clash-bykk.onrender.com/privacy
**Support URL:** https://trivia-clash-bykk.onrender.com/support

**App Privacy questionnaire:** not "Data Not Collected". Online rooms and the optional sync send data to the game server (`web/`). Declare:

| Data type | Collected for | Linked to the user? | Used for tracking? |
|---|---|---|---|
| Contact Info › Name (display name) | App Functionality | No | No |
| Identifiers › User ID (random player ID for sync) | App Functionality | No | No |
| Usage Data › Product Interaction (answers, timings, game totals) | App Functionality | No | No |

No ads, analytics or third-party SDKs. Solo and nearby games never reach the server. The full policy text is in `web/public/privacy.html`.

**Permissions used:** Local Network (`NSLocalNetworkUsageDescription`) for nearby play only. There are no camera, microphone, photo, contact or location permissions.

**Encryption export compliance:** `ITSAppUsesNonExemptEncryption = NO`. The app uses only Apple's built-in encryption (CryptoKit, Multipeer Connectivity, HTTPS).

## Age rating guidance

Some questions mention alcohol (cocktails, wine, beer), historical wars and deaths, and casino games such as roulette and poker, all as plain facts. Answer *Infrequent* rather than *None* for alcohol, tobacco or drug references, and read the violence, mature-theme and gambling questions with that in mind. There is no real or simulated gambling and no sexual content. There is no unrestricted web access and no user-generated content beyond display names, which go through a profanity filter and are visible only to people in the same room. App Store Connect works out the rating from the answers; expect it to be higher than 4+.

## Screenshots plan (6.9" and 6.5" iPhone)

1. Home: wordmark and the three modes
2. Question in progress: countdown ring, four answers
3. Reveal: "Correct!" with the points breakdown and explanation
4. Lobby: big room code, QR, players with ready states
5. Team battle lobby with team cards
6. Final results: podium and confetti

## Review notes for Apple

Paste into App Review Information › Notes:

> This is my only app in review. Beat the Clock Trivia was built from scratch for this listing; it is not based on a template, a purchased codebase or any of my other projects. What makes it different: a strict 10-second answer window timed by the host's phone (a referee engine, so answers can't be looked up or faked), an original bank of about 10,000 questions with an explanation and source for each, nearby multiplayer over Multipeer Connectivity that works with no internet, and online rooms shared by the app and the website.
>
> No login is needed. Solo: tap Solo › Start. Nearby multiplayer needs two devices on the same Wi-Fi: on device A tap Host a game › Open room; on device B tap Join a game and pick the room under "Nearby rooms" or type the 5-letter code, tap "I'm ready", then on A tap Start match. Allow Local Network access when prompted. Online play works the same way using an online room; a second player can also join at https://trivia-clash-bykk.onrender.com with the room code. The free server may take up to a minute to wake on first use.

## Before submitting

- [ ] App record created with bundle ID `com.surproductions.triviaclash`
- [ ] Build processed in TestFlight and smoke-tested on a real device (solo and a two-device nearby game)
- [x] Privacy policy and support URLs live (served by the web server: /privacy, /support)
- [ ] Screenshots captured
- [ ] Human sample review of questions (see QUESTIONS.md)
- [ ] Age rating questionnaire completed
