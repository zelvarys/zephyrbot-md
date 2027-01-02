# Command Coverage

Status of every registered command. Update this file as commands are
implemented.

Legend:

- `[x]` working today
- `[ ]` planned

## Admin

- [x] approval
- [x] lockgc
- [x] antisticker
- [x] antilink
- [x] pin
- [x] gcname
- [x] ephemeral
- [x] gdesc
- [x] delgdesc
- [x] setgpp
- [x] unpin
- [x] banword
- [x] hidetag
- [x] tagadmin
- [x] kick
- [x] kickall
- [x] groupstatus
- [x] promote
- [x] demote
- [x] invitelink
- [x] delgpp
- [x] metasecure
- [x] unlockgc

Anti-feature toggles are stored per group in `data/group_settings.json`.
`banword` supports `add`, `remove`, and `list`; running it without arguments
shows usage, while `list` shows the banned entries.
`promote`, `demote`, and `kick` accept a mention or a reply. `kickall` requires
a quick-reply confirmation and is limited to the group creator (the group
superadmin). `metasecure` is a group admin command that locks or unlocks
group info editing. `groupstatus` posts a text, image, or video status for the
current group. Group settings, member management, pins, and tags are also
admin commands. The bot must be a group admin for actions that change the group.

## AI

- [x] codex
- [x] deepseek
- [x] claude

All text, vision, and audio AI features use Gemini 3.5 Flash-Lite, with
requests rotated round-robin across the configured Gemini API keys. `/codex`,
`/deepseek`, and `/claude` are personas over the shared AI client. The chatbot
keeps a witty, opinionated, playful personality with light teasing, keeps
conversation history, responds naturally in group and private chats, and can
read images sent directly or quoted in a reply, using captions as prompts or
describing bare images. Audio transcription converts audio to MP3 and uses
Gemini.

## Bot

- [x] pair
- [x] autoreact
- [x] anticall
- [x] cdx
- [x] allgroups
- [x] groups
- [x] autotyping
- [x] del
- [x] autoread
- [x] stats
- [x] autostatus
- [x] setpp
- [x] update
- [x] sudo
- [x] banlist
- [x] broadcast
- [x] ban
- [x] unban
- [x] chatbotdm
- [x] chatbot
- [x] delpp
- [x] autovn
- [x] getprivacy
- [x] mode
- [x] restart
- [x] poststory
- [x] shell
- [x] select
- [x] shutdown

`cdx` is public, and `chatbot` is available to group admins, owner, and sudo
users. Every other command in this category is owner-only; commands that also
set `sudoAllowed` admit sudo users, while the rest exclude them.
`update` runs `git pull --ff-only`, `del` deletes a replied bot message,
`shell` runs the provided command on the host, and `poststory` requires a
replied media message. Bot toggles are persisted in `data/bot_settings.json`.
Owner details are available from `owner`.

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
- [x] wallet
- [x] username
- [x] blackjack
- [x] buy
- [x] daily
- [x] dailychallenge
- [x] use
- [x] dungeon
- [x] fish
- [x] gift
- [x] hunt
- [x] inventory
- [x] leaderboard
- [x] mine
- [x] profile
- [x] tiers
- [x] roulette
- [x] sell
- [x] shop
- [x] treasure

The economy uses `src/models/economyModel.js` and `content/economy.json`.
`profile`, `leaderboard`, and `tiers` are available without registering. Names
come from the user's WhatsApp contact name via LID, fall back to `@<id>` when
unavailable, and can be changed with `/username <username>` or removed with
`/username reset`. `profile` shows wallet, health, level, rank, and points.
`leaderboard` ranks players by points and shows each player's level, tier, and
points. `tiers` lists all available tiers and marks the current tier.

Adventure items have real uses: fishing needs a Fishing Rod and Fishing Bait,
mining needs a Pickaxe, hunting needs a Hunting Bow, and treasure
searching needs a Shovel. Weapons and armor are automatically equipped for
arena and dungeon fights, and Health Potions restore 100 HP and can be used
with `/use health potion` or automatically during fights. Health also recovers
10 HP per minute while no damage is taken. Shop sells items for half their buy
price; numbered shop and inventory messages can be answered with an item number
to buy or sell directly. `/gift <amount> @mention` sends gold to a mentioned
user. `/roulette <amount> <color>` accepts red, black, or green. `/arena
@mention` challenges another player; `/dungeon` runs an interactive multi-floor
dungeon with stronger enemies each floor; and `/dailychallenge` gives a task to
complete before claiming its gold and XP reward.

## Fun

- [x] advice
- [x] slap
- [x] numfact
- [x] quote
- [x] proverb
- [x] truth
- [x] imagefx

`imagefx <effect>` applies an effect to a replied image or sticker. Available
effects are `1917`, `metallic`, `snow`, `purplet`, `glitch`, `dramatic`, and
`matrix`.

## Games

- [x] hotseat
- [x] trivia
- [x] tictactoe
- [x] flag
- [x] hangman
- [x] scramble
- [x] wyr
- [x] wordle
- [x] numguess
- [x] quit
- [x] cluster

Every game is its own command. Solo games include `hangman`, `numguess`,
`trivia`, `wordle`, `flag`, and `scramble`.
`tictactoe` (alias `ttt`), `hotseat`, and `cluster` cover
multiplayer and lobby games.
`quit` ends all active games in the current chat.
Games do not award points or XP.

## General

- [x] addnote
- [x] transcribe
- [x] vv
- [x] getnote
- [x] getpp
- [x] listnote
- [x] menu
- [x] listoffline
- [x] owner
- [x] ping
- [x] repost
- [x] feedback
- [x] sticker
- [x] vvp
- [x] summary
- [x] delnote
- [x] url
- [x] vcfgen
- [x] screenshot
- [x] scanurl

## Search

- [x] define
- [x] animesearch
- [x] wiki
- [x] weather

## Tools

- [x] chart
- [x] xml
- [x] comrust
- [x] compy
- [x] morse
- [x] html2img
- [x] vcf
- [x] element
- [x] getfile
- [x] excel
- [x] comcpp
- [x] encode
- [x] ascii
- [x] compress
- [x] crypto
- [x] tts
- [x] translate
- [x] decode
- [x] clearchat
- [x] scan
- [x] location
- [x] hash
- [x] password
- [x] qrcode

`compy`, `comcpp`, and `comrust` compile replied source files into `.pyc` or
`.out` binaries. `chart` and `html2img` render images, while `xml`, `excel`, and
`vcf` generate documents. `getfile` downloads URLs or replied media, and `scan`
uses the shared AI vision path to extract text or QR content from a replied
image. The remaining utilities cover encoding and decoding, hashing, passwords,
morse, translation, text-to-speech, compression, QR codes, cryptocurrency
prices, location, element lookup, chat clearing, and ASCII art.
