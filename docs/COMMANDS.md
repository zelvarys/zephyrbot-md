# Command Coverage

Status of every registered command. Update this file as commands are
implemented.

Legend:

- `[x]` working today
- `[ ]` planned

## Admin

- [x] antilink
- [x] antispam
- [x] antisticker
- [x] approval
- [x] banword
- [x] delgdesc
- [x] delgpp
- [x] demote
- [x] ephemeral
- [x] gcname
- [x] gdesc
- [x] groupstatus
- [x] hidetag
- [x] invitelink
- [x] kick
- [x] kickall
- [x] lockgc
- [x] metasecure
- [x] pin
- [x] promote
- [x] setgpp
- [x] tagadmin
- [x] unlockgc
- [x] unpin

Anti-feature toggles are stored per group in `data/group_settings.json`.
`banword` supports `add`, `remove`, and `list`; running it without arguments
shows usage, while `list` shows the banned entries.
`promote`, `demote`, and `kick` accept a mention or a reply. `kickall` requires
a quick-reply confirmation and is limited to the bot owner, sudo users, or the
group creator. `metasecure` is a group admin command that locks or unlocks
group info editing. `groupstatus` posts a text, image, or video status for the
current group. Group settings, member management, pins, and tags are also
admin commands. The bot must be a group admin for actions that change the group.

## AI

- [x] codex
- [x] mood
- [x] deepseek
- [x] claude
- [x] chatbot

All text, vision, and audio AI features use NVIDIA's Nemotron 3 Nano Omni model,
with Nemotron 3.5 Bolt E4B as the text and chatbot fallback. `/codex`,
`/deepseek`, and `/claude` are personas over the shared AI client; `/mood` sets
the group chatbot tone; `/chatbot` toggles automatic replies and is available
to group admins, owner, and sudo users. The chatbot can read images sent
directly or quoted in a reply, using captions as prompts or describing bare
images. Audio transcription converts audio to MP3 and uses Omni.

## Bot

- [x] anticall
- [x] autoreact
- [x] cdx
- [x] allgroups
- [x] groups
- [x] autoread
- [x] autorecording
- [x] autotyping
- [x] del
- [x] autostatus
- [x] stats
- [x] update

Bot controls in this category are available to the owner and sudo users except
for the public `cdx` utility. `update` runs `git pull --ff-only`, and `del`
deletes a replied bot message. Owner toggles are persisted in
`data/bot_settings.json`. Owner details are available from `owner`.

## Document

- [x] chart
- [x] xml
- [x] comrust
- [x] compy
- [x] scan
- [x] html2img
- [x] vcf
- [x] getfile
- [x] excel
- [x] comcpp

`compy`, `comcpp`, and `comrust` compile replied source files into `.pyc` or
`.out` binaries. `chart` and `html2img` render images, while `xml`, `excel`, and `vcf` generate documents.
`getfile` downloads URLs or replied media, and `scan` uses the shared AI vision
path to extract text or QR content from a replied image.

## Downloader

- [x] play
- [x] gitclone
- [x] yt
- [x] spotify
- [x] tiktok
- [x] fb
- [x] gdrive
- [x] pinterest
- [x] apk
- [x] capcut

`play` downloads a song by name or URL, `yt` downloads YouTube videos, and
`gitclone` fetches GitHub repository archives. `apk`
downloads an Android app by name or package, and `spotify` downloads matching
audio for a track link.

## Adventure

- [x] arena
- [x] balance
- [x] bankbalance
- [x] beg
- [x] blackjack
- [x] buy
- [x] daily
- [x] dailychallenge
- [x] deposit
- [x] dice
- [x] dungeon
- [x] fish
- [x] gamble
- [x] gift
- [x] hunt
- [x] inventory
- [x] leaderboard
- [x] levelup
- [x] mine
- [x] petfeed
- [x] petsell
- [x] petstore
- [x] profile
- [x] rank
- [x] roulette
- [x] sell
- [x] shop
- [x] slots
- [x] treasure
- [x] username
- [x] weekly
- [x] withdraw
- [x] work

The economy uses `src/models/economyModel.js` and `content/economy.json`.
`profile`, `leaderboard`, and `rank` are available without registering. Names
come from the user's WhatsApp contact name via LID, fall back to `user_***`
when unavailable, and can be changed with `/username <username>`. `profile`,
`leaderboard`, and `rank` use economy wallet and bank balances.

## Fun

- [x] advice
- [x] slap
- [x] proverb
- [x] roast
- [x] quote
- [x] numfact
- [x] truth

## Games

- [x] hangman
- [x] hint
- [x] numguess
- [x] riddle
- [x] trivia
- [x] wordchain
- [x] wyr
- [x] wordle
- [x] tictactoe
- [x] bombshell
- [x] cluster
- [x] flag
- [x] scramble

Every game is its own command. Solo games include `hangman`, `numguess`,
`riddle`, `trivia`, `wordle`, `wordchain`, `flag`, and `scramble`.
`tictactoe`, `bombshell`, and `cluster` cover multiplayer and lobby games, and
`hint` works with the active game.

## General

- [x] addnote
- [x] delnote
- [x] feedback
- [x] getnote
- [x] getpp
- [x] listnote
- [x] listoffline
- [x] menu
- [x] owner
- [x] ping
- [x] repost
- [x] scanurl
- [x] screenshot
- [x] sticker
- [x] summary
- [x] transcribe
- [x] url
- [x] vcfgen
- [x] vv
- [x] vvp

## Media Editor

- [x] 1917
- [x] metallic
- [x] fire
- [x] glitch
- [x] purplet
- [x] light
- [x] snow
- [x] dramatic
- [x] matrix

## Owner

- [x] sudo
- [x] pair
- [x] ban
- [x] banlist
- [x] broadcast
- [x] chatbotdm
- [x] setpp
- [x] delpp
- [x] getprivacy
- [x] mode
- [x] unban
- [x] poststory
- [x] restart
- [x] select
- [x] shell
- [x] shutdown

Owner commands are restricted to the bot owner. Sudo users are excluded.
`shell` runs the provided command on the host; `poststory` requires a replied
media message.

## Search

- [x] define
- [x] animesearch
- [x] wiki
- [x] weather

## Tools

- [x] encode
- [x] ascii
- [x] compress
- [x] crypto
- [x] translate
- [x] decode
- [x] tts
- [x] clearchat
- [x] element
- [x] hash
- [x] location
- [x] morse
- [x] password
- [x] qrcode
