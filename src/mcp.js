import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { collectCloudRun, startCloudRun } from './cloud.js';
import { createDriver, TARGETS } from './drivers/index.js';
import { CancelledError } from './errors.js';
import { ACTIONS, checkRequest, parseFlow } from './flow.js';
import { checkSecrets } from './redact.js';
import { timeSpent } from './report.js';
import { runFlow } from './runner.js';
import { adviceFor, passedSteps, saveFlow } from './save-steps.js';
import { helpAfter, helpFor, linesOf, shortHelp } from './step-help.js';
import { ENGINES } from './targets.js';
import { VERSION } from './version.js';

// A line for each step, so that changes to different steps do not conflict. step-help.js takes the backslashes out.
export const STEP_LINES = linesOf(String.raw`Steps, in order. Each is an action name or an object with one action:
{"open":"https://example.com"}, \
{"launch":"com.example.app"}, \
{"install":"build/app.apk"}, \
{"tap":"Log in"}, \
{"tap":{"id":"login"}}, \
{"tap":{"text":"Remove","near":"Milk"}} (of several, the one beside or below this text; "nth":2 is the second from the top, -1 the last; "inside":{"id":"cart"} looks only there, and "above", "below", "leftOf", "rightOf" on that side; {"id":"order","has":"Milk"} is the one with this text in it, "has" can be a list, and without an id or text it is the smallest row, card or box around it), \
{"tap":{"leftOf":"Milk"}} or rightOf (the closest box, button or icon beside the words, for one without a name), \
{"tap":{"text":"Accept all","optional":true}} (goes on without it if it does not show within 3 seconds),
{"tap":{"matches":"Order #\\\\d+"}} (a regular expression for the whole text, wherever "text" works), \
{"tap":{"x":100,"y":200}} (or "50%" of the screen), \
{"doubleTap":"Photo"}, \
{"longPress":"Photo"}, \
{"hover":"Products"} (points the mouse without clicking; desktop browsers), \
{"rightClick":"report.pdf"} (opens the menu that a page has there; desktop browsers), \
{"drag":{"text":"Milk","to":"Done"}} (drops one element on another, or selects the words between two in one text), \
{"type":"hello"} (a date is "2026-12-25", a time "14:30", a slider in a phone app "80%"), \
"clear" (empties the field), \
{"select":{"id":"country","option":"Indonesia"}} (chooses from a list), \
{"upload":{"text":"Choose photo","file":"photo.png"}} (browser; "file" can be a list), \
{"download":{"text":"Export","contains":"Ada"}} (browser: taps, and checks the file that comes), \
{"camera":"qr.png"} (browser: the camera of the page shows this picture), \
{"microphone":"hello.wav"} (browser: the page hears this sound), \
{"key":"enter"} (in a browser also "down" or "ctrl+k"; Android also up, down, left, right and ok, as on the remote control of a TV, and crown on a watch), \
{"swipe":"up"}, \
{"swipe":{"direction":"left","text":"Milk"}} (over one element), \
{"zoom":"in"} (or "out": two fingers; {"zoom":{"direction":"in","text":"Map"}} over one element), \
{"scrollTo":"Terms"}, \
{"scrollTo":{"text":"Indonesia","in":{"id":"countries"}}} (inside one list), "back", \
"reload" (browser: loads the page again, to see what stays; fails if the server does not know this address), \
"home", \
{"location":{"latitude":-6.2,"longitude":106.8}}, \
{"location":{"route":["-6.2, 106.8","-6.21, 106.82"],"speed":"40 km/h"}} (moves along these places, and ends on arrival), \
{"wait":500}, \
{"waitFor":"Welcome"},
{"assertVisible":"Welcome"} (on Android also a toast, right after the tap that brings it up), \
{"assertVisible":{"text":"Newsletter","state":"checked"}} (or "not checked", "selected", "disabled", "enabled"; iOS says "selected" of tabs only; browser also "expanded", "collapsed", "pressed"), \
{"assertVisible":{"id":"result","count":3}} (exactly so many show on the screen), \
{"assertNotVisible":"Error"}, \
{"remember":{"matches":"Order #(\\\\d+)","as":"order"}} (reads a text, or the part in brackets, for later steps: {"assertVisible":"Your order \${order}"}), \
{"request":{"url":"http://localhost:3000/api/orders","body":{"tea":2},"read":"id","as":"order"}} (calls a server from this computer, to prepare data; also "method", "headers", "status" to expect, "secret" for a bearer token), \
{"assertAddress":"/thanks"} (browser: the address of the page holds this), \
{"assertSent":{"address":"/api/cart","method":"POST","contains":{"quantity":2}}} (browser: the page sent this to the server; "contains" can also be a text, or left out; "count":1 fails if it was sent twice, to test an impatient double tap on "Pay", and "count":0 if it was sent at all), \
{"mail":1025} (browser: takes the mails that the app under test sends to localhost:1025 by SMTP without encryption, and passes none on; put it before the step that makes the app send one), \
{"assertMailed":{"text":"Confirm","to":"ada@example.com"}} (waits for a mail with this text; either field is enough), \
{"assertMailLink":"Sign in"} (browser, after openMail: opens this link of the mail as the scanners of companies do, before people see the mail, and then taps it; fails if the link is used up by then, or if it unsubscribes whoever only opens it; use it in place of the tap; "shows" is a text on the page that it leads to, "scripts":false is a scanner that runs no scripts), \
"assertMailReads" (browser, after openMail: fails if the mail says "Hello undefined", if a link or a picture has no whole address or its server does not answer, if Gmail or Outlook leaves out its pictures, styles or end, or if it is wider than a phone; also takes "except"), \
{"openMail":"Confirm"} (the same, and shows that mail in a tab, to tap its link or remember its code; back leaves it), \
{"assertQr":"https://example.com/tickets/"} (reads the QR code on the screen, and fails if it does not hold this or is hard to scan: light on dark, without a free edge, pale or too fine; "as":"ticket" keeps what it holds, for {"open":"\${ticket}"}; bare "assertQr" tells what it holds), \
{"assertCopied":"SAVE20"} (the copied text holds this, to check a "Copy" button), \
{"clipboard":"SAVE20"} (puts this text on the clipboard, to test a "Paste" button; also takes "secret"), \
{"assertShared":"https://shop.example/tea"} (browser on a phone: a "Share" button gave the phone this title, text, address or file name), \
"assertNoErrors" (no broken script, logged error or failed request so far in a browser, no error in the log of a phone app; {"assertNoErrors":{"except":"analytics"}} passes over some), \
"assertNoSecrets" (the page, or the files of the phone app, hand out no key that only a server may know, such as one of Stripe or OpenAI; also takes "except"), \
"assertPreview" (browser: a shared link shows a title, a description and a picture of the page in apps such as WhatsApp and Slack; also takes "except"), \
"assertPrints" (browser: on paper or saved as a PDF the page is complete: nothing is lost in a part that scrolls, nothing such as a cookie banner lies on every sheet; also takes "except"), \
"assertFindable" (browser: nothing keeps the page out of Google, such as a noindex, robots.txt or a wrong canonical address; also takes "except"), \
{"person":"Ben"} (browser: from here on another person acts, in a browser of their own that is signed in to nothing; {"person":"first"} goes back to the one before, unless a person step before the first open named them; to test chats, invitations and roles; also takes "device"), \
"assertNoTracking" (browser: before the visitor agrees to cookies, or after a tap that refuses: no Google Analytics, Meta Pixel, Hotjar or the like followed them since the flow began; also takes "except"), \
"assertInstallable" (browser: people can put the web app on their home screen: manifest, name, start page and icons are there and load; also takes "except"), \
"assertWorksOffline" (browser, Chromium: the web app opens without a network from what its service worker saved, with its pictures, scripts and designs; also takes "except"), \
"assertWrongClock" (browser: opens the page on a device whose clock is 3 hours behind and then ahead, or as far as "by" says, and fails if it shows times that cannot be, such as "in 3 hours" for a new message, signs people out or breaks; also takes "steps" and "except"), \
"assertSameDay" (browser, Chromium: opens the page again in three time zones and fails if a date without a time shows a day too early in one; also takes "except"), \
"assertLight" (browser: the open page loaded 3 MB or less, no text without compression and no picture far larger than it shows; {"assertLight":"1MB"} allows less; phone app: no file is there twice and no picture has far more pixels than the screen, and with {"assertLight":"50MB"} the whole app has no more than that; also takes "except"), \
"assertLinks" (browser: no link of the page leads nowhere, also those to other sites; also takes "except"), \
{"compare":"shots/home.png"} (the screen looks like this saved picture; if there is none yet, the step fails and its screenshot in the report is the one to save; "allow" is the percentage that may differ, "of" compares only one part, such as {"of":{"id":"cart"}}, "whole":true the whole page in a browser, and "except" leaves out what always changes, such as {"except":["Last updated",{"id":"ad"}]}), \
"assertLabels" (no button, link or field without a name for screen readers; also takes "except"), \
"assertCleanText" (no text shows what only a program should see, such as "undefined", "NaN", "[object Object]", "{{name}}", the key of a translation or "CafÃ©"; also takes "except"), \
"assertCalm" (browser: nothing keeps moving for people who asked their device for less motion; watches for 11 seconds; also takes "except"), \
"assertContrast" (no words too pale to read by WCAG AA; also takes "except"), \
"assertVoiceControl" (browser: no button, link or field with another hidden name than the words that show, which people say who steer with their voice; also takes "except"), \
"assertScreenReader" (browser: no picture without a description, frame without a title, missing page language, or headings that skip a level; also takes "except"), \
"assertPictures" (browser: no picture that does not load, that is drawn in another shape than its own, or that is enlarged until it looks blurry, also further down the page; also takes "except"), \
"assertJumps" (browser: follows the links to parts of the page, such as a table of contents, and fails if a part lies behind a fixed bar, if its address does not lead there when it is opened directly, or if the Tab key does not go on there; also takes "except"), \
"assertHighContrast" (Chromium: shows the page in the contrast themes of Windows, which replace its colors, and fails if an icon, a switch, the edge of a field, what is chosen or the focus of the keyboard cannot be seen there; changes nothing; also takes "except"), \
"assertRightToLeft" (browser: lays the page out from right to left, as for Arabic or Hebrew, and fails if something stays at its old side, touches or covers something else there, or makes the page scroll sideways; a page in such a language is looked at as it is; also takes "except"), \
"assertBars" (browser: fails if a bar that stays at the top or the bottom hides the first or the last text or button of the page for good, or if such bars leave less than half of the screen free, also with the phone held sideways and with text of twice the size; also takes "except"), \
"assertFullHeight" (browser, on a phone: fails if the address bar of the browser pushes buttons, fields or texts off the screen, because something is as high as 100vh; also takes "except"), \
"assertNotch" (Chromium, on a phone: for pages with viewport-fit=cover, fails if the camera at the edge of the screen or the home bar lies over buttons or texts, upright and sideways; also takes "except"), \
"assertLinksShow" (browser: no link inside a text that only its color tells from the words around, which people who do not see colors well miss; also takes "except"), \
"explore" (goes through the app by itself, a web app from the page that is open and a phone app from its first screen, opens links, taps buttons, fills in forms with made-up answers, and lists what is broken with the way to get there: crashes, script errors, failed requests, dead links, empty screens, what does not fit or has no name; saves a flow like problem-1.yaml that repeats each, to run again after the repair; sends nothing that could change something on the server, and taps no "Buy" or "Delete" in a phone app, unless {"explore":{"send":true}}; "known":"known-problems.txt" passes over the problems in that file, saved from problems.txt in the report; also "screens":20, "time":"2m" and "except"), \
"check" (runs every check that needs no settings on the open page or screen in one go, such as assertFast, assertLabels, assertContrast, assertLinks and assertSecure, and lists what fails by topic; {"check":{"pages":20}} does so on 20 pages of the site, {"check":{"without":["assertFindable"],"except":["ads.example"]}} leaves some out, and {"check":{"known":"known-problems.txt"}} fails only for problems that are not in that list), \
"suggest" (browser: tries what the open page can do, such as its search, the heads of its tables, its list with more pages, dialogs, tooltips, suggestions, dates, text fields and empty forms, lists the steps that work and what does not, and saves them as the flow suggested.yaml; sends nothing that could change something on the server; {"suggest":{"without":["assertExplains"]}} leaves steps out), \
"assertFits" (browser: the page does not scroll sideways, and no edge cuts off words or buttons; also takes "except"), \
"assertTapSize" (no button or link too small or too close to others for a finger, by WCAG AA; {"assertTapSize":44} asks for 44 pixels, in apps pt or dp; also takes "except"), \
{"assertTranslated":[{"tap":"Deutsch"}]} (does these steps, which switch the language, and lists the texts that nobody translated; in phone apps [{"language":"de-DE"},{"launch":"com.example.app"}]; also takes "except", as {"steps":[...],"except":"Ada"}), \
{"assertKeepsLanguage":[{"tap":"Deutsch"}]} (browser: switches the language, and fails if people land on the home page in place of the page they were on, or if the old language is back after a reload or on the pages that the links lead to; also takes "except", as {"steps":[...],"except":"Blog"}), \
"assertRoom" (browser: spaces all texts wider and makes them 35% longer, as in a translation, and lists what is then cut off or lies over other words; also takes "longer", in percent, and "except"), \
{"assertDialog":"Settings"} (browser: taps this button, which opens a dialog, and fails if the dialog has no name, does not take the focus, lets Tab or the wheel reach the page behind it, has buttons off the screen, stays open on Escape or does not give the focus back; closes it; also takes "except"), \
{"assertAnnounces":"Add to cart"} (browser: taps the button, and fails if screen readers do not say what the page says then, such as a toast, or if it is gone before people can read it or use its Undo button; also takes "says", a text of the message, and "except"; use it in place of the tap), \
{"assertSlides":"Next slide"} (browser: turns the carousel of this button, and fails if the keyboard or, on a phone, a finger cannot do it, if it moves by itself without a button to stop it, if a finger cannot scroll the page over it, or if Tab leads to slides that nobody sees), \
{"assertMenu":"More"} (browser: opens the menu of this button and closes it without choosing anything, and fails if entries are off the screen or covered, if a tap beside it or Escape does not close it, if the keyboard cannot open it or reach its entries, or if the focus gets lost), \
{"assertTabs":"Reviews"} (browser: goes from the open tab to this one and back, and fails if what was typed in one is gone then, if the keyboard does not open it, or if aria-selected or aria-current does not say which is open), \
{"assertExpands":"Delivery"} (browser: opens and closes a question of an FAQ, an accordion or a "Show more", and fails if the keyboard cannot do it, if aria-expanded does not say so, if the text in it is cut off, if Tab leads into it while it is closed, or if a second tap does not close it), \
{"assertLetsGo":"Delete"} (browser: puts a finger on this button, slides it away and lifts it, as people do to scroll, and fails if the button acted all the same; alone it tries the first 15 buttons and links in the window; "steps" bring the button on the page; also takes "except"), \
{"assertHover":"Products"} (desktop browser: points at this, and fails if the tooltip or menu that comes up closes when the pointer goes to it, goes over the edge of the window, stays on Escape although it lies over other words, or never comes for the keyboard; also takes "except"), \
{"assertArrives":"Orders"} (browser: reads on, taps the link, and fails if the new page of an app starts as far down as the old one was, keeps its title or address, or if screen readers say nothing of it; also takes "except"), \
{"assertExplains":"Sign up"} (browser: taps the button of a form that was left empty or filled in wrongly, and fails if no text says what is wrong, if it is off the screen or screen readers do not say it, or if filled fields are empty again; also takes "except"), \
{"assertSorts":"Price"} (browser: taps the head of a table column and fails if the column is then not in order, such as 10 before 9 or dates sorted as text; also takes "except"), \
{"assertPages":"Next"} (browser: taps this button, such as Next or Load more, until the list ends, 10 pages at most or as "pages" says, and fails if entries stand on two pages, if fewer show than the page counts, or if the last page leads nowhere; without a value it scrolls to the end instead; also takes "except"), \
{"assertCalendar":"Arrival"} (browser: picks a day in the calendar of this field, also in time zones far ahead and behind, and fails if the field or the form then holds another day, if the keyboard cannot choose one, or if Escape does not close the calendar; also takes "except"), \
{"assertRange":"Price"} (browser: moves the knob of this slider and leaves it somewhere else; fails if a finger or the mouse, the keyboard, or a tap on the line cannot move it, if screen readers do not hear its value, or if its two knobs pass or block each other; also takes "except"), \
{"assertReorders":{"text":"Milk","to":"Bread"}} (browser: drags an entry of a list to the place of another, and fails if the old order is back after a reload, if the keyboard cannot move it, or, on a phone, if a finger on the list cannot scroll the page; also takes "except"), \
{"assertExports":"Export CSV"} (browser: taps, and fails if the CSV or Excel file that comes lacks rows or values of the table on the page, tears cells apart, breaks letters such as ü in Excel, or holds what a spreadsheet runs as a formula; also takes "except"), \
{"assertAddsUp":{"text":"Total","of":"Price"}} (browser: fails if a total is not the sum of its amounts; "of" is the head of a column, a list of names such as ["Subtotal","Tax"], or {"list":"Green tea"}, a text of one entry of a cart; also takes "minus" such as "Discount", "times" such as "Quantity", and "offBy"), \
{"assertFresh":[{"tap":"Order 7"},{"tap":"Delete"},{"tap":"Orders"}]} (browser: start on a page with a list, do steps that change an entry and come back; fails if the page still shows the old state, which a page that is loaded again does not; also takes "except"), \
{"assertOtherTab":[{"tap":"Sign out"}]} (browser: opens the page in a second tab, does these steps in the first, and fails if the second still shows the old state when somebody comes back to it, such as private data or an old cart; also takes "except"), \
{"assertNewVersion":[{"tap":"Reports"}]} (browser: does these steps in a tab that was open while a new version of the app went online, so the server no longer has the scripts that they load, and fails if the page is then empty, does nothing or shows an error without saying to load it again; also takes "except"), \
{"assertOldBrowser":{"browser":"iOS 16","steps":[{"tap":"Add to cart"}]}} (browser: opens the page and does these steps again without what scripts and styles cannot use in an older browser, and fails if a text or a step is lost, a script stops, or a text turns unreadable, with the function or the style that is missing; "browser" also takes a list of names such as Safari 16.3, Chrome 109 or Firefox 115, and is iOS 16 and Chrome 109 without it; also takes "except"), \
{"assertWorksWithoutStorage":[{"tap":"Add to cart"}]} (browser: opens the page and does these steps again while localStorage, sessionStorage and IndexedDB refuse or are full, as with all cookies blocked or on a device without space, and fails if the page stays empty or something does not come then; without steps it looks at the page alone; also takes "except"), \
{"assertBrowserTranslates":[{"tap":"Add to cart"}]} (browser: opens the page and does these steps again while it is translated as Chrome does it, which puts font elements in the place of texts, and fails if the page breaks then or goes on showing an old text, as many React apps do; also takes "except"), \
{"assertAdBlocker":[{"tap":"Sign up"}]} (browser: opens the page and does these steps again while trackers and ads are stopped, as ad blockers do, and fails if something does not come then, such as the page after a button that waits for Google Tag Manager; without steps it looks at the page alone; "block" names parts of more addresses to stop; also takes "except"), \
{"assertShareable":[{"tap":"Green"}]} (browser: does these steps, such as a search, a filter, a tab or an opened entry, opens the address of the page in a fresh tab, and fails if somebody who gets that address does not see the same; also takes type steps, and "except", as {"steps":[...],"except":"Updated"}), \
{"assertFilters":{"steps":[{"tap":"Green"}],"shows":"Green"}} (browser: chooses a filter, and fails if entries of the list then hold none of the texts in "shows", or if fitting ones from before are gone), \
{"assertPicks":{"text":"Bog","into":"City"}} (browser: types into a field with suggestions, and fails if the arrow keys and Enter do not choose one, if Enter sends the form instead, if Escape does not close the list, or if the choice is gone when the person goes on; also takes "option", the suggestion to choose, and "except"), \
{"assertSearch":{"text":"Jasmine","into":"Search"}} (browser: types something that the search finds, and fails if it is not found in small letters, with a space after it or without accents, if nothing says so when there is no result, if the entries do not come back once the field is empty, or if "(" breaks it; also takes "except"), \
{"assertComposes":"Message"} (browser: writes a word into this field as people write Japanese or Chinese, and fails if the Enter that only takes the word of the keyboard sends the message or adds a tag, or if the field changes the text while it is written; also takes "except", such as ["Safari"]), \
{"assertDecimals":"Price"} (browser: types an amount into this field with a dot, with a comma and with its thousands apart, as people in different countries do, and fails if 10,05 becomes 1005 or NaN, if the page shows another result for it, or if the field takes whole numbers only; also takes "except"), \
"assertFields" (browser: no field makes an iPhone zoom in, brings up the wrong keyboard, keeps password managers and codes from messages out, or refuses a paste; also takes "except"), \
{"assertConsent":{"text":"Reject all","accept":"Accept all"}} (browser: put it right after open; refuses in the question about cookies, and fails if services follow the visitor before or after that, if the page asks again once it is opened anew, if it cannot be scrolled afterwards, or if "accept" shows and the refusal does not; also takes "except"), \
{"assertSelectsAll":"Select all"} (browser: ticks the box for all entries of a list, takes one out and in again, and fails if an entry is left out, if hidden ones are ticked as well, if the box shows something else than the entries, if a count such as "3 selected" is wrong, or if the space bar cannot; leaves nothing ticked; a box without a name is found as {"leftOf":"Name"}; also takes "except"), \
{"assertNewTab":"Green tea"} (browser: opens an entry or link in a new tab, as with Ctrl or a long press, and then with a tap, and fails if it is no real link, if it opens in the same tab, if both lead to different pages, or if the server does not know the address; ends on the page that it leads to; also takes "except"), \
{"assertSwitch":"Notifications"} (browser: turns a switch or a "Like" button, and fails if the space bar cannot, if screen readers do not hear whether it is on, if it is back once the page is opened anew although it was sent or kept, or if it stays turned although the server refused; leaves it as it was; also takes "except"), \
{"assertStepper":"+"} (browser: taps the button that makes an amount larger, also quickly, makes it smaller down to its end and types one, and fails if taps get lost, if it goes below zero, if somebody who types 3 gets 13, or if screen readers do not hear it; "least": 1 stops at 1, where the next tap would take an entry out of a cart; leaves the amount as it was; also takes "except"), \
"assertCountdown" (browser: watches the time left until a code can be sent again or an offer ends, and fails if it falls behind while the phone is locked, goes too fast, goes below zero, stops early or is read out each second; waits up to "timeout", 60 s, for its end; also takes "text", a text beside it, "then", the start of a button or text that has to come at the end and no sooner, "keeps": true if it must not start over when the page is opened anew, and "except"), \
"assertNotFound" (browser: opens an address of the site that does not exist, and an entry like the open one that does not, such as /teas/999999999, and fails if that page is empty, goes on loading, says nothing, has no link that leads on, or answers 200; also takes "except"), \
"assertAutofills" (browser: fills in the form as the browser does with a kept address or password, then types the same, and fails if only the first loses a value, leaves the button off, or ends in an error; also takes "except"), \
"assertPastes" (browser: pastes into each text field what people copy, and fails if a field refuses it, if only the first digit of a code arrives in its boxes, or if a card number, an IBAN, a phone number or a code is cut off because of its spaces; also takes "except"), \
"assertShowsPassword" (browser: types into each password field that has an eye or a "Show password" box, shows and hides the text with a tap and the keyboard, and fails if that sends the form, if the keyboard or screen readers cannot tell or use it, if the text is lost, or if iPhones write its first letter large; sends nothing; also takes "except"), \
"assertTyping" (browser: types into each text field, and fails if the focus is gone after a letter, the cursor jumps to the end when somebody types in the middle, or letters or spaces get lost; also takes "except"), \
"assertNoSnooping" (browser: types a made-up mail address, password, name and message into the form, sends nothing, and fails if another site gets them already, also as a hash or packed, as session recorders and ad pixels do, or if a password goes to the own server or into the storage of the browser; also takes "except"), \
"assertNames" (browser: types names and mail addresses that real people have into the fields for them, such as O'Brien, José Núñez, a single name or anna+shop@example.com, and fails if a field refuses or changes them; also takes "except"), \
"assertLimits" (browser: fills each text field that has a counter, and each longer one with a maxlength, over its limit, and fails if text is cut off without a word, if the counter is wrong after typing, pasting or emojis, if an emoji is cut in half, or if screen readers do not hear the counter; also takes "except"), \
"assertRests" (browser: puts the page in the background for 10 minutes that pass in seconds, and fails if it goes on asking for the same more than once a minute; also takes "except"), \
"assertBacksOff" (browser: lets every request for data fail with 503 for 5 minutes that pass in seconds, and fails if the page asks for the same more than 40 times, which keeps a server down; also takes "except"), \
"assertScrollbars" (Chromium on a desktop device: opens the page with scrollbars that take room, as on Windows, and fails if the page then moves sideways, which 100vw does, or if a box shows an empty or a second bar; also takes "except"), \
"assertFonts" (browser: opens the page while its fonts are on their way and again without them, as in the Lockdown Mode of iPhones, and fails if texts do not show meanwhile, or if icons turn into words or empty boxes; also takes "except"), \
"assertHydrates" (browser: for pages that a server draws and scripts take over, as with Next.js, Nuxt and SvelteKit; holds the scripts back while it types, and opens the page in another time zone, language and theme; fails if a password would land in the address, if what was typed gets lost, or if the framework reports a page that differs; also takes "except"), \
"assertScrolls" (Chromium: pulls with a finger, or turns the wheel on a desktop, over each large map, frame and scrolling box, and fails if the page stands still, or if "overflow: hidden" was left on it; also takes "except"), \
"assertSelectable" (browser: selects and copies order numbers, IBANs, codes, addresses and longer texts of the page without touching the clipboard, and fails if "user-select: none" or a script stops that, or if line numbers, unseen signs or an advertisement come along; also takes "except"), \
"assertContacts" (browser: fails if a link calls another number or writes to another address than it shows, if its number or address cannot work or comes from a template, or if a number in the footer or the contact details is no link; also takes "except"), \
"assertShortcuts" (browser: presses single letters, numbers and signs, and fails if one does something, also while somebody types in an editor or a field of a web component, or copies with ctrl+c; "keys" names those that are there on purpose, as in {"assertShortcuts":{"keys":["j","k"]}}; also takes "except"), \
"assertAsksOnce" (browser: opens the page again, and fails if it asks its server for the same data twice, or sends 5 or more requests that differ only in an id, one for each entry of a list; also takes "except"), \
"assertPlays" (browser: starts each video and sound of the page for a moment, and fails if one does not play, if nothing starts it, if a video with sound has no captions, or if it is meant to start by itself and browsers do not let it; takes "except"), \
"assertLoading" (browser: opens the page again, holds the answers with its data back for 4 seconds, and fails if the page meanwhile shows no sign that something is coming, or says something untrue, such as "No orders yet" or "0 items"; takes "except"), \
"assertCopes" (browser: opens the page again with other data in the answers of its server, empty lists, very long texts and lists with one entry, and fails if it breaks, stays empty, no longer fits, does not say that there is nothing or counts '1 items'; {"assertCopes":"many"} lets each list grow to 2000 entries, and fails if the page stands still; {"assertCopes":"missing"} leaves out each value that shows, one after the other; also takes "except"), \
{"assertForbids":[{"tap":"Delete"}]} (browser: in place of the steps that only this person may do; holds back what they send until the server got the same without a session, as another site could forge it, and from each other "person" of the flow, and fails if the page shows that one of them did it; also takes "from", "to" and "except"), \
{"assertPrivate":"Order 1042"} (browser: name a text of the open page that only this person may see, after another "person" step has signed somebody else in; asks the server for it again with their session and without any, opens the address as they do, and fails if one of them gets it; also takes "from" and "except"), \
{"assertHidesAccounts":{"account":"ada@example.com","into":"Email","steps":[{"type":{"into":"Password","text":"not-the-one"}},{"tap":"Sign in"}]}} (browser, on a test system: sends the form with the name of a test account and with made-up ones, three times each, and fails if a text, the page, the status, a value of the answer or the time tells them apart; "first" takes steps that open the form; also takes "except"), \
{"assertSignsIn":[{"type":{"into":"Email","text":"ada@example.com"}},{"type":{"into":"Password","secret":"test_password"}},{"tap":"Sign in"}]} (browser: put it on a page that only people who are signed in see; forgets the session, opens the same address, does these steps, and fails if people then land on another page than they asked for, or if the sign-in page sends them to a foreign site that stands in its address), \
{"assertSignsOut":[{"tap":"Account"},{"tap":"Sign out"}]} (browser: put it on a page that only people who are signed in see; does these steps, and fails if Back or the address still shows private data, the server still answers with the old session, or its key stays in the browser; also takes "except"), \
"assertHandlesErrors" (browser: opens the page again with each of its requests for data answered by 500, and fails if it stays empty, loads forever or silently leaves something out; also takes "except"; with {"tap":"Send"} it taps that button instead, answers what it sends by 500 without reaching the server, and fails if the page says nothing, moves on, loses what was filled in or keeps the button off; "answer":"none" is a lost connection in place of the 500, and 401 or 429 another code), \
"assertSecure" (browser: no sign-in cookie that scripts can read or that travels without encryption, no password in an address, nothing loaded or sent over http://; phone app: no setting that allows http:// or lets other apps in; also takes "except"), \
{"assertEscapes":{"into":"Comment","steps":[{"tap":"Send"}]}} (browser: types a harmless tag, quotes and an ampersand, does the steps, and fails if the page takes them for HTML or shows codes such as &amp;), \
{"assertSaves":"Save"} (browser: taps the button that saves a filled form, opens the page again, and fails if a field no longer holds what was filled in; use it in place of the tap; "steps":[{"tap":"Edit"}] leads back to a form that opens in a dialog), \
{"assertNoOverwrite":"Save"} (browser: a second tab changes another field of the same form and saves first, then this one saves; fails if the first change is gone; use it in place of the tap, after changing a field; "with":{"Notes":"Call back"} says what the other person writes, "steps":[{"tap":"Edit"}] leads to a form in a dialog; both changes are really saved), \
"assertUnsaved" (browser: reloads a page with a filled-in form, and fails if it neither asks nor has the texts again; {"assertUnsaved":[{"tap":"Home"}]} leaves it with these steps instead, and "again" has the steps that lead to the form once more), \
{"assertWizard":"Continue"} (browser: with a step of a form filled in, taps this button, goes back with the button of the page and with the browser, and fails if an answer is gone then, or if what was typed in the next step is; "back" names the button if it is not called Back or Previous; use it in place of the tap), \
{"assertCancels":{"text":"Cancel","steps":[{"tap":"Edit"}]}} (browser: with a form open and a text in it changed, taps the button, and fails if the change still shows on the page, in the form when "steps" open it again, or after the page is opened anew; also takes "confirm", the button that gives up the change if the page asks, such as "Discard"; use it in place of the tap), \
"assertRenews" (browser: opens the page again while the server answers 401 to all that it asks for with a session, until it asks for a new one, such as with POST /auth/refresh; fails if it does not ask, asks several times at once, or does not show the same afterwards; sign in first; also takes "except"), \
{"assertExpires":{"text":"Save","steps":[{"type":{"into":"Password","secret":"test_password"}},{"tap":"Sign in"}]}} (browser: ends the session while a form is filled in, taps the button, and fails if the page says nothing, says that it is saved, or loses what was filled in; "steps" sign in again and are needed if the page leads to a sign-in; use it in place of the tap), \
{"assertUndoes":{"text":"Archive","near":"Green tea"}} (browser: taps the button and then the undo that the page offers, and fails if not everything comes back in its old place, or if it is gone again when the page is opened anew; "undo" names that button if it does not say Undo or Restore, "confirm" and "steps" as in assertDeletes; use it in place of the tap), \
{"assertDeletes":{"text":"Delete","near":"Green tea"}} (browser: taps the button, says yes if the page asks, and fails if it neither asks nor offers an undo, or if the thing is there again when the page is opened anew; "gone" is a text of the thing if "near" does not name it, "confirm" the button for yes, "steps" lead to the thing; it is really deleted; use it in place of the tap), \
{"assertUploads":{"text":"Choose photo","file":"photo.png"}} (browser: picks the file, then in other tabs one of a wrong kind and an empty one, and fails if the page says nothing; "max":"5MB" tries a larger one, "remove" is the button that takes the file away, after which the same one is picked again, "send" the button of a form that only its server checks, "steps" lead to the field or fill in the rest; use it in place of upload), \
{"assertHidesPlace":{"text":"Choose photo","steps":[{"tap":"Save"}]}} (browser: picks a photo that holds the place where it was taken, as those of phones do, and fails if the picture that the page then shows still holds it; "page" is the address of the page that shows it, if it is another one; "file" a JPEG of your own; use it in place of upload), \
{"assertUpright":{"text":"Choose photo","steps":[{"tap":"Save"}]}} (browser: picks a photo as a phone that is held upright stores it, and fails if the picture that the page then shows lies on its side; takes "page" as assertHidesPlace does; use it in place of upload), \
{"assertDrops":{"text":"Drop photos here","file":"photo.png"}} (Chromium with a desktop device: drags the file over the page and drops it on the area; fails if the page does not take it, does not show that it would, or if nothing says so afterwards, if the browser opens a file that falls beside the area, or if there is no way without dragging), \
{"assertRetries":"Place order"} (browser: the server gets what the tap sends, its answer is lost, and the button is tapped again; fails if people cannot try again, if the old error stays, or if the server did it twice; "again" is another button that tries again, or a list of steps, "once" a text that has to be there one time more afterwards, "steps" lead to it; it really sends, so use a test server; use it in place of the tap), \
{"assertReconnects":"/live"} (browser: opens the page in a second tab, cuts its WebSocket for 3 seconds as a restart of the server does, and fails if the page does not connect again, asks without a pause, does not subscribe again, or holds two connections then; with "meanwhile":[{"request":{"url":"http://localhost:3000/messages","body":{"text":"Hello"}}}] and "once":"Hello" it also fails if the page misses that text or shows it twice; "steps" lead to the place), \
{"assertStaysPut":{"meanwhile":[{"request":{"url":"http://localhost:3000/messages","body":{"text":"Hello"}}}],"once":"Hello"}} (browser: first scroll into the middle of a chat or a feed, or type half a message; then something new comes, and the step fails if it moves what was on the screen, empties a field, takes the cursor out of it, or closes what was open; at the end of a chat the new text has to come into view), \
{"assertServerChecks":"Place order"} (browser: taps the button of a filled form; before the form goes out, its server gets it with one wrong value at a time, such as an empty required field or less than "min", and the step fails if the server takes one; "with":{"Quantity":-1} adds wrong values by labels, "to" names a server of another site that is yours; a wrong form that is taken is really saved, so use a test server; use it in place of the tap), \
{"assertSendsOnce":"Place order"} (browser: taps the button twice before the server answers, and fails if the order goes out twice; the first one is really sent; use it in place of the tap), \
{"assertOnlyOnce":"Redeem"} (browser: taps something that may be done once, such as the last seat or a coupon; the server gets the request 8 times at the same moment and once more after that, and the step fails if it does more than one; "to" names a server of another site that is yours; use a test server, and use it in place of the tap), \
{"assertTakesNo":"Find shops near me"} (browser: taps a button that asks for the location, the camera, the microphone, the screen, a passkey or notifications, answers no, and fails if the page says nothing, goes on loading, or leaves its switch on), \
{"assertNotBlocked":"Pay with PayPal"} (browser: taps a button that opens a window or a picker, copies or shares, while the server answers late, and fails if the page does it only after the answer, which Safari and pop-up blockers stop), \
{"assertBusy":"Save"} (browser: taps the button while the server takes 3 seconds, and fails if nothing on the page changes within one second, or if a spinner goes on turning after the answer; what it sends is really sent; use it in place of the tap), \
{"assertEnter":"Sign in"} (browser: presses Enter in each one-line field of the form that this button sends, and fails if nothing happens, if Enter presses another button such as "Show password", or sends twice; nothing reaches the server; fill in the form first; also takes "except"), \
{"assertReaches":"Imprint"} (browser: goes to the end of the page again and again, and fails if a link there cannot be tapped, as a list that loads more by itself pushes it away or a bar lies over it), \
{"assertLatestWins":[{"tap":"Tea"},{"tap":"Coffee"}]} (browser: does these steps, lets the answer to the first one arrive last, and fails if the page then shows the old result; for searches, filters and tabs; also takes type steps, and "except", as {"steps":[...],"except":"Updated"}), \
"assertReacts" (browser: the open page showed something new within 200 ms after each tap and key so far; {"assertReacts":"500ms"} allows more; put it after the taps), \
"assertKeyboard" (browser: Tab reaches every control, leaves it again and shows where it is, not hidden behind a fixed bar; also takes "except"), \
"assertFast" (browser and Android; browser: the largest part of the page showed within 2.5 seconds, and nothing jumped while it loaded; {"assertFast":"4s"} allows more time; Android: the app started within 5 seconds, or 2 if it was still in memory; put it after launch), \
{"assertBack":[{"tap":"Shoes"}]} (browser: does these steps, goes back, and fails if the address, the place in a list or what was filled in is not as before; scroll down first), \
"assertKeeps" (turns the phone and back, in a desktop browser makes the window narrow and wide again, in an app on Android also lets the system end the app in the background, and fails if what was typed or ticked, an open dialog or the screen itself is gone; put it after the steps that fill something in; "turned" or "ended" does one of them; also takes "except", as {"assertKeeps":{"except":"Newsletter"}}), \
{"assertNoLeak":[{"tap":"Open"},{"tap":"Close"}]} (Android and Chromium: repeats steps that end where they began, and names what the app or the page keeps in memory each time), \
{"screenshot":"name"}, \
"tree", \
{"run":"login.yaml"} (the steps of that file), \
{"run":{"steps":["back"],"when":"Rate us"}} (only if this text shows; "when" also takes {"notVisible":"Home"} and {"target":"ios"}, and "file" can stand instead of "steps"; "retry":2 runs them again up to twice if one fails; "with":{"email":"ada@example.com"} puts values in the place of \${email} in them, and a list of such values runs them once for each), \
{"appearance":"dark"} (or "light"), \
{"forget":"cookies"} (browser: ends the sign-in while the page stays open, as when a session runs out; "everything" also empties localStorage, sessionStorage and databases), \
{"cpu":"slow"} (browser, Chromium: pages run four times slower from here on, as on a usual phone; "slowest" is eight times, "normal" ends it; good before assertReacts and assertFast), \
{"vision":"no green"} (browser, Chromium: shows pages as people see them who do not see green, to look at in screenshots; or "no red", "no blue", "no colors", "blurred", and "normal" ends it), \
{"prefers":"reduced motion"} (browser: what the person asks their device for; or "more contrast", "forced colors", and "nothing" ends them), \
{"rotate":"landscape"} (or "portrait"; not on a desktop), \
{"fold":"closed"} (or "half", "open"; Android on the device "foldable"), \
{"network":"offline"} (or "online"; browser and Android; "slow", browser only, is a weak phone network, to see what shows while a page loads), \
{"mock":{"address":"/api/cart","status":500,"body":{"error":"full"}}} (browser: answers these requests instead of the server, to test errors; "delay":"5s" holds the answer back, also the server's own, to test loading screens; "times":1 answers only the next request, to test a second try; "file":"cart.json" is the answer from a file; "off":true ends it), \
{"socket":{"address":"/live","on":{"type":"join"},"send":[{"type":"joined"}]}} (browser: answers a WebSocket instead of the server, put it before the page connects; without "on", "send" goes out at once; "closed":true ends the connection and refuses new ones, false takes them again; "off":true asks the server again), \
{"cookie":{"name":"session","value":"abc","address":"https://example.com"}} and {"localStorage":{"name":"theme","value":"dark","address":"https://example.com"}} (browser, before "open": the site finds this, to start signed in; "secret":"name" in place of "value" for a token), \
{"saveSession":"ada"} (browser, after signing in: keeps the sign-in on this computer under a name) and {"useSession":"ada"} (before "open", in any later flow: starts signed in), \
{"allow":"notifications"} (or "clipboard" for a "Paste" button, or "passkeys" to create them and sign in with them; browser: what a person would allow when the page asks).
{"language":"id-ID"} and {"timezone":"Asia/Jakarta"} count for apps launched after them; in a browser they go before the first open. {"clock":"2026-12-31T23:59"} (browser: the time that pages see; also "now") before the open, and {"clock":{"forward":"30m"}} lets time pass at once, to test countdowns and sessions that expire.
{"type":{"text":"Ann","into":"Name"}} taps the field "Name" and replaces what is in it; {"type":"Ann"} types into the selected field, after what is there. Typed text shows as ••• in results; {"type":{"text":"hello","reveal":true}} shows it. {"type":{"codeFrom":"two_step_key","into":"Code"}} types the code that an authenticator app would show, from the key in OPEN_SIMULATOR_SECRET_TWO_STEP_KEY. For passwords use {"type":{"secret":"name"}},
which types the environment variable OPEN_SIMULATOR_SECRET_NAME. {"open":{"url":"https://staging.example.com","user":"ada","secret":"name"}} opens a site behind a browser password. {"dialog":"accept"} before a tap accepts the browser dialogs it opens; otherwise they are dismissed. On iOS and Android: {"addMedia":"photo.png"} puts a photo or video on the phone for the photo picker (then {"tap":"Photo,"} on iOS, \
{"tap":"Photo taken on"} on Android), \
{"textSize":"largest"} (or "large", "normal"; also in browsers) shows whether a layout breaks with big text, \
{"biometrics":"enrolled"} sets up Face ID or a fingerprint, and {"biometrics":"match"} (or "noMatch") answers when the app asks for it, "logs" returns what the app logged, \
{"assertNotified":"Your order is ready"} waits until the app launched last showed a notification with this text (also "app"), and {"openNotification":"Your order is ready"} taps it, to see where it leads, \
{"launch":{"app":"com.example.app","fresh":true}} forgets its data first, "permissions":{"location":"allow","contacts":"deny"} in launch answers for the user (or "ask"; "all" is every one), "restart":false instead comes back to a running app as it was left (after "home"; true ends it first), and a crash of the app fails the step.
On Android only: {"sms":"Your code is 123456"} (also "from") lets a text message arrive, to test sign-in codes; {"call":"ring"} (or {"state":"ring","from":"+15551234567"}, then "answer", "end") is a phone call that comes in while the app is used; {"battery":5} (or {"level":5,"saver":true}, or "charging":true) is a weak battery; {"background":{"ended":true}} leaves the app, lets Android end it to have its memory, and comes back, to see what the app lost ({"background":"10s"} only leaves it, also on iOS). On iOS only: {"push":{"title":"Order","body":"On its way","data":{"order":7}}} sends the app a push notification; the app has to be allowed to show them first.
On Android only: {"open":{"url":"https://example.com/a","app":"com.example.app"}} opens a link in the app, and {"install":{"path":"build/app.apk","grant":false}} lets it ask for permissions, which you then tap. iOS apps ask by default, unless you set "grant":true. {"install":{"path":"new.apk","update":true}} after an older version was installed and used tests the update, on Android and iOS: start the app again and look whether the sign-in and the data are still there.
Add "exact":true to a tap to refuse unclear matches.
Actions: ${Object.keys(ACTIONS).join(', ')}.`);

const target = z.enum(TARGETS);
/** Some agents send the list as text, or one step without a list. */
const asList = (given) => {
  let value = given;
  try {
    if (typeof given === 'string') value = JSON.parse(given);
  } catch {
    return given;
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? [value] : value;
};
const stepList = z.preprocess(asList, z.array(z.union([z.string(), z.record(z.string(), z.any())])).min(1));
const steps = stepList.describe(shortHelp(STEP_LINES));
const device = z.string().optional().describe('Such as "iPhone 17", "Pixel 9" or "Desktop Chrome"; Android uses profiles such as pixel_7, and "watch", "tv", "foldable", "car", "desktop" or "headset"');
const engine = z.enum(ENGINES).optional().describe('Browser only');

const IDLE_MINUTES = 30;
const MAX_PROGRESS = 500;
// Many clients give up on a call after 60 seconds, whatever progress it reports.
const CLOUD_WAIT = 50;
const wait = z
  .number()
  .min(0)
  .max(3600)
  .optional()
  .describe(`Seconds to wait before answering that the run goes on, default ${CLOUD_WAIT}. Use more, such as 600, only if your client allows calls that long`);

const newDir = () => mkdtemp(join(tmpdir(), 'open-simulator-'));
const say = (text) => ({ content: [{ type: 'text', text }] });

/** Which numbers a tap takes, because the picture can have more pixels. */
function screenLine({ screen, finalScreenshot }) {
  if (!screen || !finalScreenshot) return undefined;
  const { width, height, scale = 1 } = screen;
  return `\nScreen: ${width}x${height}. Taps by x and y use these units${scale === 1 ? ', and so does the screenshot' : `. The screenshot has ${scale} pixels per unit, so divide a position in it by ${scale}`}.`;
}

/** An agent that wrote a step wrongly gets its help with the error, and needs no second question. */
function withHelp(err) {
  const help = err.code === 'usage' && helpAfter(STEP_LINES, err.message);
  if (help) err.message += `\n\n${help}`;
  return err;
}
/** Not async: a call that waits here would let a later one overtake it. */
function flowOf(steps) {
  try {
    return parseFlow(steps);
  } catch (err) {
    throw withHelp(err);
  }
}

/** The report as text, with the final screen as an image. */
async function reply(report, dir) {
  const lines = report.steps.map((s) => `${s.ok ? 'ok' : s.retried ? 'tried again after a failure:' : 'FAILED'} ${s.person ? `${s.person}: ` : ''}${s.action}${s.error ? `: ${s.error}` : s.output ? `: ${s.output}` : s.screenshot ? `: ${s.screenshot}` : ''}${(s.notes ?? []).map((n) => `\n  note: ${n}`).join('')}`);
  const text = [
    `${report.ok ? 'Passed' : 'Failed'} on ${report.device}`,
    ...lines,
    report.startError ? `The simulator did not start: ${report.startError}` : `\nOn screen now:\n${report.finalElements ?? report.captureError}`,
    screenLine(report),
    report.finalElements !== undefined && report.captureError && `\nNot captured: ${report.captureError}`,
    // On this machine the agent saw the wait itself. In the cloud it only sees this.
    report.url && timeSpent(report) && `\nTime: ${timeSpent(report)}`,
    `\nReport and screenshots: ${dir}`,
    report.url && `Run: ${report.url}`,
    report.run?.sha && `Tested: ${report.run.branch} at ${report.run.sha.slice(0, 7)}`,
    ...(report.warnings ?? []).map((w) => `Note: ${w}`),
  ];
  const content = [{ type: 'text', text: text.filter(Boolean).join('\n') }];
  if (report.finalScreenshot) {
    const png = await readFile(join(dir, report.finalScreenshot));
    content.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
  }
  return { content, isError: !report.ok };
}

/** Runs one piece of work at a time, in the order it was asked for. */
function createQueue() {
  let last = Promise.resolve();
  return (signal, work) => {
    const result = last.then(() => {
      if (signal?.aborted) throw new CancelledError('cancelled');
      return work();
    });
    last = result.catch(() => {});
    return result;
  };
}

/** Progress messages keep clients from timing out during a wait. */
function progressOf({ sendNotification, _meta }) {
  let progress = 0;
  return (message) => {
    if (_meta?.progressToken === undefined || progress >= MAX_PROGRESS) return;
    const params = { progressToken: _meta.progressToken, progress: ++progress, message };
    // The client may be gone already; that must not fail the work.
    Promise.resolve(sendNotification({ method: 'notifications/progress', params })).catch(() => {});
  };
}

export function createServer({ idleMs = Number(process.env.OPEN_SIMULATOR_IDLE_MINUTES ?? IDLE_MINUTES) * 60_000 } = {}) {
  const server = new McpServer({ name: 'open-simulator', version: VERSION });
  // The simulator takes one call at a time. Cloud runs that push share the working copy, so they queue as well.
  const onSimulator = createQueue();
  const onCheckout = createQueue();
  const closing = new AbortController();
  let driver;
  let deviceName;
  let idle;
  let stoppedIdle = false;
  let lastStart = { target: 'browser', options: {} };
  // What passed on this simulator since it started, for simulator_save.
  let passed = [];
  // The cloud run whose result came after that, as `{flow, ok, device}`.
  let inCloud;
  // Runs this server asked for, so that an id is enough to find one again.
  const cloudRuns = new Map();
  let lastRun;
  // The flow of each of them.
  const cloudFlows = new Map();

  /** Wait a while for a cloud run, then return its result or how to ask again. */
  const collect = async (run, { started, wait = CLOUD_WAIT, ...options }) => {
    const outDir = await newDir();
    const waitMs = Math.max(wait * 1000 - (Date.now() - started), 0);
    const result = await collectCloudRun({ ...run, outDir, waitMs, ...options });
    if (!result.pending) {
      const flow = cloudFlows.get(run.id);
      if (flow) inCloud = { flow: { ...flow, steps: passedSteps(flow.steps, result) }, ok: result.ok, device: result.device };
      return reply({ ...result, warnings: run.warnings }, outDir);
    }
    const lines = [
      `Not finished yet, so neither passed nor failed: ${result.progress}.`,
      `Call simulator_cloud_result with id "${result.id}"${cloudRuns.has(result.id) ? '' : ` and repo "${result.repo}"`} to get the result. The run goes on meanwhile, so you can do other work first. Do not start it again.`,
      result.url && `Run: ${result.url}`,
      ...(run.warnings ?? []).map((w) => `Note: ${w}`),
    ];
    return say(lines.filter(Boolean).join('\n'));
  };

  const stopDriver = async () => {
    clearTimeout(idle);
    const old = driver;
    driver = undefined;
    await old?.stop();
  };
  const watchIdle = () => {
    clearTimeout(idle);
    if (!driver || !(idleMs > 0)) return;
    idle = setTimeout(() => {
      onSimulator(undefined, async () => {
        stoppedIdle = Boolean(driver);
        await stopDriver();
      }).catch((err) => console.error(`open-simulator: ${err.message}`));
    }, idleMs);
    idle.unref();
  };
  /** Do `work` on the simulator once earlier calls are done, unless the client cancels or leaves. */
  const exclusive = (extra, work) => {
    const signal = AbortSignal.any([extra.signal, closing.signal]);
    return onSimulator(signal, async () => {
      clearTimeout(idle);
      try {
        return await work(signal);
      } finally {
        watchIdle();
      }
    });
  };

  server.registerTool(
    'simulator_start',
    {
      description:
        'Start a simulator on this machine. Browsers run anywhere; Android needs KVM and iOS needs a Mac. If it cannot run here, use simulator_cloud_run. It stops by itself after 30 minutes without use.',
      inputSchema: {
        target: target.default('browser'),
        device,
        engine,
        serial: z.string().optional().describe('Android only: use this running emulator or connected phone instead of starting a new emulator, by its serial number, name or model, or "any" for one that no other run uses'),
      },
    },
    async ({ target, ...options }, extra) => {
      checkRequest({ target, ...options });
      return exclusive(extra, async (signal) => {
        await stopDriver();
        stoppedIdle = false;
        passed = [];
        driver = await createDriver(target, options, { signal });
        deviceName = options.device;
        lastStart = { target, options };
        return say(`Ready: ${driver.device}`);
      });
    },
  );

  server.registerTool(
    'simulator_do',
    {
      description: 'Run steps on the started simulator. Without one, steps that begin with open get a desktop browser. Returns each result, the elements on screen, and a screenshot.',
      inputSchema: { steps },
    },
    async ({ steps }, extra) => {
      const flow = flowOf(steps);
      checkSecrets(flow.steps);
      const progress = progressOf(extra);
      return exclusive(extra, async (signal) => {
        // A page needs no choice of a device first. After a rest, the same browser comes back.
        if (!driver && flow.steps[0].action === 'open' && lastStart.target === 'browser') {
          stoppedIdle = false;
          passed = [];
          driver = await createDriver('browser', lastStart.options, { signal });
          deviceName = lastStart.options.device;
        }
        if (!driver) {
          throw new Error(`no simulator is running${stoppedIdle ? ', because it was not used for a while' : ''}; call simulator_start first`);
        }
        checkRequest({ target: driver.target, steps: flow.steps });
        const outDir = await newDir();
        const onStep = (entry, i) => progress(`step ${i + 1} of ${flow.steps.length}: ${entry.action} ${entry.ok ? 'ok' : 'failed'}`);
        const report = await runFlow(driver, flow, { outDir, signal, deviceName, onStep, tapScale: true });
        passed.push(...passedSteps(steps, report));
        inCloud = undefined;
        return reply(report, outDir);
      });
    },
  );

  server.registerTool(
    'simulator_save',
    {
      description:
        'Save what you did with simulator_do since the simulator started, or the steps of the cloud run whose result came last, as a flow file, a test that anybody can run again. Steps that failed are left out. For a browser on this machine it then runs the file once in a new one and says whether it passes. End with a step that checks the result, such as assertVisible, before you save.',
      inputSchema: {
        file: z.string().describe('Where to write it, in the folder of the project, such as tests/checkout.yaml'),
        replace: z.boolean().optional().describe('Write over a file that exists'),
      },
    },
    async ({ file, replace }, extra) =>
      exclusive(extra, async (signal) => {
        const { options } = lastStart;
        const flow = inCloud?.flow ?? { target: lastStart.target, ...(options.device && { device: options.device }), ...(options.engine && { engine: options.engine }), steps: passed };
        const { target, device } = flow;
        if (!flow.steps.length) throw new Error(`no step passed ${inCloud ? 'in the last cloud run' : 'since the simulator started'}, so there is nothing to save; call simulator_do or simulator_cloud_run first`);
        const text = await saveFlow(file, flow, { replace });
        const notes = adviceFor(flow.steps).map((line) => `Note: ${line}`);
        const saved = [`Saved ${flow.steps.length} ${flow.steps.length === 1 ? 'step' : 'steps'} as ${file}:`, '', text.trimEnd(), '', ...notes].join('\n');
        const command = `npx -y github:delfrinandopranata/open-simulator#v1 ${target === 'browser' ? 'run' : 'run or cloud'} ${file}`;
        if (inCloud?.ok) return say(`${saved}\nIt passed from the start in the cloud, on ${inCloud.device}. Run it again with: ${command.replace('run or cloud', 'cloud')}`);
        if (target !== 'browser') return say(`${saved}\nNot tried from the start yet. Do that once, with: ${command}`);
        // The one that the agent uses stays as it is.
        const fresh = await createDriver('browser', { device, engine: flow.engine }, { signal });
        try {
          const outDir = await newDir();
          const report = await runFlow(fresh, parseFlow(text), { outDir, signal, deviceName: device, onStep: () => {} });
          const result = report.ok
            ? `It passes from the start in a new browser. Run it with: ${command}`
            : 'In a new browser it does not pass, see below. Mostly the steps need something that an earlier one left behind, such as an account that exists now. Change the file, and run it again.';
          const { content, isError } = await reply(report, outDir);
          return { content: [{ type: 'text', text: `${saved}\n${result}` }, ...(report.ok ? [] : content)], isError };
        } finally {
          await fresh.stop();
        }
      }),
  );

  server.registerTool(
    'simulator_steps',
    {
      description: 'Say how steps of simulator_do and simulator_cloud_run are written, with all that they take. Call it before you use one for the first time. A word such as "cookies" finds the steps about that.',
      inputSchema: {
        names: z.preprocess((given) => (typeof given === 'string' ? given.split(',') : given), z.array(z.string().trim().min(1)).min(1).max(20)).describe('Names of steps, such as ["mock","assertConsent"], or words'),
      },
    },
    ({ names }) => say(helpFor(STEP_LINES, names).join('\n\n')),
  );

  server.registerTool('simulator_stop', { description: 'Stop the simulator.', inputSchema: {} }, (_, extra) =>
    exclusive(extra, async () => {
      await stopDriver();
      stoppedIdle = false;
      return say('Stopped');
    }),
  );

  server.registerTool(
    'simulator_cloud_run',
    {
      description:
        'Run steps on a fresh, free GitHub machine: a real iOS simulator, Android emulator or browser. Takes 1 to 15 minutes, so it usually answers with an id first; then call simulator_cloud_result. Several runs can go on at once. Needs a public repository that has the open-simulator workflow, or a private one with runner self-hosted. Each run starts clean, so include every step. Steps and reports in a public repository can be read by anyone.',
      inputSchema: {
        target,
        steps: stepList.describe('The steps, in order, written as for simulator_do, such as [{"open":"https://example.com"},{"tap":"Log in"},{"assertVisible":"Welcome"}]. simulator_steps says what there is and how a step is written'),
        device,
        engine,
        app: z.string().optional().describe('Path in the repository of an .apk, .app or zipped .app to install first'),
        runner: z.string().optional().describe('Free GitHub machine label; default is an Intel Mac for ios. Use macos-latest for apps built only for Apple silicon, or self-hosted in a private repository, for a computer that its owner connected to it'),
        repo: z.string().optional().describe('owner/name; default is the current repository'),
        push: z
          .boolean()
          .optional()
          .describe('Start by pushing a commit to the current branch, for sign-ins that may not start workflows'),
        ref: z.string().optional().describe('Branch to test; default is the default branch'),
        wait,
      },
    },
    async ({ steps, wait, ...options }, extra) => {
      const started = Date.now();
      const signal = AbortSignal.any([extra.signal, closing.signal]);
      const onStatus = progressOf(extra);
      const start = () =>
        startCloudRun({ ...options, flow: JSON.stringify(steps), signal, onStatus }).catch((err) => {
          throw withHelp(err);
        });
      const run = await (options.push ? onCheckout(signal, start) : start());
      cloudRuns.set(run.id, run);
      const { target, device, engine, app } = options;
      cloudFlows.set(run.id, { target, ...(device && { device }), ...(engine && { engine }), steps: app ? [{ install: app }, ...steps] : steps });
      lastRun = run.id;
      return collect(run, { started, wait, cancelRun: true, signal, onStatus });
    },
  );

  server.registerTool(
    'simulator_cloud_result',
    {
      description: 'Get the result of a cloud run that had not finished: the same answer as simulator_do. If it still goes on, says what it is doing; call it again then.',
      inputSchema: {
        id: z.string().optional().describe('From simulator_cloud_run; default is the newest run of this session'),
        repo: z.string().optional().describe('owner/name; needed only for a run from another session and another repository'),
        wait,
      },
    },
    async ({ id = lastRun, repo, wait }, extra) => {
      if (!id) throw new Error('this session has started no cloud run; pass its id');
      const signal = AbortSignal.any([extra.signal, closing.signal]);
      return collect({ id, repo, ...cloudRuns.get(id) }, { started: Date.now(), wait, signal, onStatus: progressOf(extra) });
    },
  );

  /** End everything this server started. Safe to call more than once. */
  const stop = async () => {
    closing.abort();
    await onSimulator(undefined, stopDriver);
  };
  return { server, stop };
}

export async function serve() {
  // Standard output carries the protocol, so nothing else may write there.
  console.log = console.info = console.debug = console.error;
  const { server, stop } = createServer();
  const done = new Promise((resolve) => {
    process.stdin.on('end', resolve);
    process.stdin.on('close', resolve);
    process.stdout.on('error', resolve);
    for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, resolve);
  });
  await server.connect(new StdioServerTransport());
  await done;
  await stop();
}
