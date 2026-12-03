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

- [ ] antibeg
- [ ] antibot
- [ ] antidelete
- [ ] antiedit
- [ ] antigame
- [ ] antilink
- [ ] antiscam
- [ ] antispam
- [ ] antisticker
- [ ] antitag
- [ ] antivideo
- [ ] antivv
- [ ] antivn
- [ ] banword
- [ ] bancountry
- [ ] demote
- [ ] demoteall
- [ ] events
- [ ] hyper
- [ ] kick
- [ ] kickall
- [ ] mute
- [ ] muteuser
- [ ] promote
- [ ] smart
- [ ] unmute
- [ ] unmuteuser
- [ ] warn
- [ ] warnreset
- [ ] warns

## AI

- [x] codex
- [x] deepseek
- [x] claude

Implemented as personas over the shared Gemini client. They draw from the same
daily AI quota as `ask` and `story`.

## Bot

- [ ] anticall
- [ ] autoreact
- [ ] cdx
- [ ] sudo
- [ ] delcmd
- [ ] delvar
- [ ] react
- [ ] reload
- [ ] mod
- [ ] cmdreact
- [ ] fancy
- [ ] getvar
- [ ] listvar
- [ ] listcmd

## Document

- [ ] getfile
- [ ] json
- [ ] ics
- [ ] chart
- [ ] collage
- [ ] xml
- [ ] zip
- [ ] comhtml
- [ ] compy
- [ ] csv
- [ ] diary
- [ ] doc
- [ ] excel
- [ ] html
- [ ] html2img
- [ ] comcpp
- [ ] scan
- [ ] pdf
- [ ] table
- [ ] vcf
- [ ] word

## Downloader

- [ ] capcut
- [ ] apk
- [ ] gdrive
- [ ] gitclone
- [ ] pinterest
- [~] play
- [~] reddit
- [ ] soundcloud
- [ ] spotify
- [~] fb
- [ ] threads
- [x] tiktok
- [ ] twitter
- [x] yt
- [ ] ytmp4
- [ ] yturld

`play` currently aliases `song`, and `fb` aliases `facebook`. Those aliases do
not yet cover the full planned behavior.

## Adventure

- [ ] arena
- [ ] balance
- [ ] bankbalance
- [ ] beg
- [ ] blackjack
- [ ] buy
- [ ] daily
- [ ] dailychallenge
- [ ] deposit
- [ ] dice
- [ ] dungeon
- [ ] fish
- [ ] gamble
- [ ] gift
- [ ] hunt
- [ ] inventory
- [~] leaderboard
- [ ] levelup
- [ ] mine
- [ ] petfeed
- [ ] petsell
- [ ] petstore
- [~] profile
- [ ] rank
- [ ] roulette
- [ ] sell
- [ ] shop
- [ ] slots
- [ ] treasure
- [ ] weekly
- [ ] withdraw
- [ ] work

Existing `profile`, `leaderboard`, and `rank`-style data are the starting point
for the economy model.

## Fun

- [ ] advice
- [ ] hug
- [ ] ascii
- [ ] compliment
- [ ] fact
- [ ] joke
- [ ] proverb
- [ ] slap
- [ ] quote
- [ ] roast
- [ ] ship
- [ ] numberfact
- [ ] truth
- [ ] waifu

## Games

- [ ] anagram
- [ ] eye
- [~] hangman
- [ ] hint
- [~] numguess
- [~] riddle
- [~] trivia
- [ ] wordchain
- [ ] wyr
- [ ] wordle
- [x] tictactoe

Existing games are reachable through `game <type>`; dedicated commands are
planned.

## General

- [ ] addnote
- [ ] afk
- [x] chatbot
- [ ] delnote
- [ ] gcstatus
- [x] vv
- [ ] vvp
- [ ] getnote
- [ ] getpp
- [ ] getppp
- [ ] listnote
- [x] menu
- [x] owner
- [x] ping
- [ ] quoted
- [ ] repost
- [ ] runtime
- [ ] sprem
- [x] sticker
- [ ] url
- [ ] uptime

## Group

- [ ] adduser
- [ ] approval
- [ ] approve
- [ ] creategc
- [ ] delgdesc
- [ ] delgpp
- [ ] device
- [ ] emojimix
- [ ] ephemeral
- [ ] exit
- [ ] gcname
- [ ] gdesc
- [ ] getjids
- [ ] gppp
- [ ] hidetag
- [ ] invitelink
- [ ] invite
- [ ] join
- [x] summary
- [ ] listoffline
- [ ] listonline
- [ ] lockgc
- [ ] membertag
- [ ] pair
- [ ] pin
- [ ] setgoodbye
- [ ] setgpp
- [ ] setwelcome
- [ ] tagadmin
- [ ] tagall
- [ ] transcribe
- [ ] unlockgc
- [ ] vcfgen
- [ ] viewrequest
- [ ] scanurl

## Media

- [ ] attp
- [ ] meme
- [x] tts
- [ ] togif
- [ ] tomp3
- [ ] toimg
- [ ] tojpeg

## Media Editor

- [ ] 1917
- [ ] blackpink
- [ ] devil
- [ ] fire
- [ ] glitch
- [ ] hacker
- [ ] ice
- [ ] impressive
- [ ] leaves
- [ ] light
- [ ] matrix
- [ ] metallic
- [ ] neont
- [ ] purplet
- [ ] sand
- [ ] snow
- [ ] thunder

## Owner

- [ ] aibadge
- [ ] allgroups
- [ ] alwaysonline
- [ ] autoread
- [ ] autorecording
- [ ] autostatus
- [ ] autotyping
- [ ] ban
- [ ] block
- [ ] blocklist
- [ ] bot
- [x] broadcast
- [ ] callink
- [ ] chatbotdm
- [ ] delpp
- [ ] del
- [ ] forward
- [ ] getprivacy
- [ ] install
- [ ] mention
- [ ] metasecure
- [x] mode
- [ ] p-status
- [ ] permit
- [ ] poststory
- [ ] report
- [x] restart
- [ ] save
- [ ] savestatus
- [ ] select
- [ ] setcmd
- [ ] setemoji
- [ ] setmenuimage
- [ ] setpp
- [ ] setvar
- [ ] shell
- [ ] shutdown
- [x] stats
- [ ] unban
- [ ] uninstall
- [ ] update

## Search

- [x] define
- [ ] animesearch
- [ ] wiki
- [x] weather

## Tools

- [ ] base64
- [ ] clearchat
- [ ] location
- [ ] ip
- [ ] element
- [ ] encode
- [ ] hash
- [ ] password
- [x] translate
- [ ] morse
- [ ] urlencode

## Developers

- [ ] Zelvarys
- [ ] Resolute

Informational section only.

## Existing commands outside the planned menu

These are implemented today and registered under the categories shown:

- AI: `ask`, `story`, `mood`
- Games: `games`, `game`, `bombshell`, `cluster`, `tictactoe`
- Tools: `translate`, `compress`, `qrcode`, `crypto`
- Search: `define`, `weather`
- General: `menu`, `chatbot`, `sticker`, `reveal`, `register`, `feedback`, `ping`,
  `owner`
- Group: `summary`
- Media: `tts`
- Downloader: `download`, `song`, `youtube`, `tiktok`, `facebook`
- Adventure: `profile`, `leaderboard`
- Owner: `delete`, `broadcast`, `groups`, `mode`, `restart`, `stats`
