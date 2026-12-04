# Command Coverage

Status of every command in `PLANNED_MENU.md`. Update this file as commands are
implemented.

Legend:

- `[x]` working today
- `[~]` partially covered by an existing command or alias
- `[ ]` planned

Existing commands that are not in the planned menu are listed at the end. They
remain available unless removed.

## Admin

- [x] antibeg
- [x] antibot
- [x] antidelete
- [x] antiedit
- [x] antigame
- [x] antilink
- [x] antiscam
- [x] antispam
- [x] antisticker
- [x] antitag
- [x] antivideo
- [x] antivv
- [x] antivn
- [x] banword
- [x] bancountry
- [x] demote
- [x] demoteall
- [x] events
- [x] hyper
- [x] kick
- [x] kickall
- [x] mute
- [x] muteuser
- [x] promote
- [x] smart
- [x] unmute
- [x] unmuteuser
- [x] warn
- [x] warnreset
- [x] warns

Anti-feature toggles are stored per group in `data/group_settings.json`.
`hyper on` enables all anti-features at once. `antidelete` restores deleted
messages from the in-memory cache, and `antiedit` reports edited messages.
`antibot` removes messages that look like unknown bot commands. `banword` and
`bancountry` support `add`, `remove`, `list`, `on`, and `off`. `muteuser`
deletes messages from the selected member. `warn` removes a member at three
warnings. `smart` lets the chatbot answer all text messages in that group.
`kickall` and `demoteall` require `confirm` and are owner-only.

## AI

- [x] codex
- [x] deepseek
- [x] claude

Implemented as personas over the shared Gemini client. They draw from the same
daily AI quota as `ask` and `story`.

## Bot

- [x] anticall
- [x] autoreact
- [x] cdx
- [x] sudo
- [x] delcmd
- [x] delvar
- [x] react
- [x] reload
- [x] mod
- [x] cmdreact
- [x] fancy
- [x] getvar
- [x] listvar
- [x] listcmd

Custom commands are created with `/setcmd` and can use `{args}`, `{user}`,
`{command}`, and `{prefix}` placeholders. Variables are managed with
`setvar`, `getvar`, `listvar`, and `delvar`.

## Document

- [x] getfile
- [x] json
- [x] ics
- [x] chart
- [x] collage
- [x] xml
- [x] zip
- [x] comhtml
- [x] compy
- [x] csv
- [x] diary
- [x] doc
- [x] excel
- [x] html
- [x] html2img
- [x] comcpp
- [x] scan
- [x] pdf
- [x] table
- [x] vcf
- [x] word

`doc` creates a Word-compatible `.doc`, `word` creates `.docx`, and `excel`
creates `.xlsx`. `pdf`, `ics`, `vcf`, `zip`, `json`, `xml`, and `csv` generate
files without third-party document libraries. `getfile`, `zip`, and `collage`
download URLs; `collage` accepts up to four images. `chart`, `table`, and
`html2img` render through `rsvg-convert`, falling back to an SVG document.
`diary` stores entries under `data/diary/`. `scan` uses the Gemini vision quota
to extract text or QR content from a replied image.

## Downloader

- [x] capcut
- [x] apk
- [x] gdrive
- [x] gitclone
- [x] pinterest
- [x] play
- [x] reddit
- [x] soundcloud
- [x] spotify
- [x] fb
- [x] threads
- [x] tiktok
- [x] twitter
- [x] yt
- [x] ytmp4
- [x] yturld

`play`, `fb`, and `yt` are dedicated commands now, while the older `song`,
`facebook`, and `youtube` names remain as extras. `reddit` uses the generic
`yt-dlp` media path. `apk` downloads open-source packages from F-Droid.
`spotify` resolves track links and downloads matching audio.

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
- [x] weekly
- [x] withdraw
- [x] work

The economy uses `src/models/economyModel.js` and `content/economy.json`.
`profile` and `leaderboard` remain backed by `userModel` points, while `rank`
combines user level/XP with economy net worth.

## Fun

- [x] advice
- [x] hug
- [x] ascii
- [x] compliment
- [x] fact
- [x] joke
- [x] proverb
- [x] slap
- [x] quote
- [x] roast
- [x] ship
- [x] numberfact
- [x] truth
- [x] waifu

## Games

- [x] anagram
- [x] eye
- [x] hangman
- [x] hint
- [x] numguess
- [x] riddle
- [x] trivia
- [x] wordchain
- [x] wyr
- [x] wordle
- [x] tictactoe

`hangman`, `numguess`, `riddle`, and `trivia` are dedicated commands now and
share the same engines as `game <type>`. `anagram`, `wordle`, and `wordchain`
run as dedicated games, and `hint` works with the active game.

## General

- [x] addnote
- [x] afk
- [x] chatbot
- [x] delnote
- [x] gcstatus
- [x] vv
- [x] vvp
- [x] getnote
- [x] getpp
- [x] getppp
- [x] listnote
- [x] menu
- [x] owner
- [x] ping
- [x] quoted
- [x] repost
- [x] runtime
- [x] sprem
- [x] sticker
- [x] url
- [x] uptime

## Group

- [x] adduser
- [x] approval
- [x] approve
- [x] creategc
- [x] delgdesc
- [x] delgpp
- [x] device
- [x] emojimix
- [x] ephemeral
- [x] exit
- [x] gcname
- [x] gdesc
- [x] getjids
- [x] gppp
- [x] hidetag
- [x] invitelink
- [x] invite
- [x] join
- [x] summary
- [x] listoffline
- [x] listonline
- [x] lockgc
- [x] membertag
- [x] pair
- [x] pin
- [x] setgoodbye
- [x] setgpp
- [x] setwelcome
- [x] tagadmin
- [x] tagall
- [x] transcribe
- [x] unlockgc
- [x] vcfgen
- [x] viewrequest
- [x] scanurl

## Media

- [x] attp
- [x] meme
- [x] tts
- [x] togif
- [x] tomp3
- [x] toimg
- [x] tojpeg

## Media Editor

- [x] 1917
- [x] blackpink
- [x] devil
- [x] fire
- [x] glitch
- [x] hacker
- [x] ice
- [x] impressive
- [x] leaves
- [x] light
- [x] matrix
- [x] metallic
- [x] neont
- [x] purplet
- [x] sand
- [x] snow
- [x] thunder

## Owner

- [x] aibadge
- [x] allgroups
- [x] alwaysonline
- [x] autoread
- [x] autorecording
- [x] autostatus
- [x] autotyping
- [x] ban
- [x] block
- [x] blocklist
- [x] bot
- [x] broadcast
- [x] callink
- [x] chatbotdm
- [x] delpp
- [x] del
- [x] forward
- [x] getprivacy
- [x] install
- [x] mention
- [x] metasecure
- [x] mode
- [x] p-status
- [x] permit
- [x] poststory
- [x] report
- [x] restart
- [x] save
- [x] savestatus
- [x] select
- [x] setcmd
- [x] setemoji
- [x] setmenuimage
- [x] setpp
- [x] setvar
- [x] shell
- [x] shutdown
- [x] stats
- [x] unban
- [x] uninstall
- [x] update

Owner toggles are persisted in `data/bot_settings.json`. `install` and
`uninstall` call npm, `update` runs `git pull --ff-only`, and `shell` runs the
provided command on the host. `poststory`, `save`, and `savestatus` require a
replied media message. `del` deletes a replied bot message; the older `delete`
command remains available. `bot` is now the owner info command, while the
chatbot toggle keeps the `chat` alias.

## Search

- [x] define
- [x] animesearch
- [x] wiki
- [x] weather

## Tools

- [x] base64
- [x] clearchat
- [x] location
- [x] ip
- [x] element
- [x] encode
- [x] hash
- [x] password
- [x] translate
- [x] morse
- [x] urlencode

## Developers

- [ ] Zelvarys
- [ ] Resolute

Informational section only.

## Existing commands outside the planned menu

These are implemented today and registered under the categories shown:

- AI: `ask`, `story`, `mood`
- Downloader: `download`, `song`, `youtube`, `facebook`
- Games: `games`, `game`, `bombshell`, `cluster`
- General: `reveal`, `register`, `feedback`
- Owner: `delete`, `groups`
- Tools: `compress`, `qrcode`, `crypto`
