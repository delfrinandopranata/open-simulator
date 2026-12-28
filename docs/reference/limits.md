# Limits

What does not work, or works differently from a real device in the hand.

## Cloud runs

- Cloud runs start fresh each time. In our tests a browser took under 2 minutes, Android about 3 and iOS 5 to 13. Every report says where the time went. There is no live remote screen: [GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) forbid using its machines as a remote desktop, or for work unrelated to the repository.
- `--runner` takes GitHub's free standard machines, and `self-hosted` in a [private repository](../how-to/use-a-private-repository.md). Anything else needs `--allow-paid`.

## iOS

- On GitHub's machines the iPhone starts without services that apps rarely need, such as Siri, widgets, Spotlight and push notifications, because they keep its processors busy for minutes. The `push` step works without them. To test with them, add `all-services: 'true'` to the inputs of the action in your workflow.
- iOS apps must be built for the simulator. App Store files do not run there.
- iOS cloud runs use an Intel Mac, because GitHub's free Apple silicon Macs often have a very long queue. An app built only for Apple silicon needs `--runner macos-latest`.
- On iOS, apps get text as the flow types it: the keyboard corrects no words, capital letters, quotes or dashes. For Safari and apps opened with `open`, this is a setting of the simulator that is put back at the end, and one that was running before keeps the iPhone's corrections until it starts again.
- On iOS, web pages inside apps, the share sheet, the photo picker and the Face ID question come from other processes. They are read point by point, which takes some seconds on a free cloud Mac and can miss a short line of text that stands alone.
- iOS tells no name of a field that only showed a hint while it was empty. A flow finds such a field by its hint also after it typed into it, until the app starts again. A field that the app filled itself needs a name, such as `accessibilityLabel` in React Native.
- iOS does not tell which button or row is chosen, and lists some sliders that an app draws itself, as the one of `@react-native-community/slider`, without a name or a value. Then a flow cannot check or set them. The same goes for the tabs of Flutter apps: check for what the tab shows instead.
- The camera and notifications cannot be set by `permissions` on iOS: a simulator has no camera, and Apple's tools leave out the notifications. The step says so for `allow`, and is refused for `deny` and `ask`. Tap the answer when the app asks.

## Android

- Android always starts a new emulator and removes it afterwards. To use an emulator that is already running, pass `--serial emulator-5554`. A real phone also needs `--allow-physical`, because flows can change what is on it; its animation settings are put back at the end.
- Android's own `uiautomator dump` leaves out the labels of fields in Flutter apps. So open-simulator describes an Android screen with a small [reader of its own](../../test/android/reader), which finds them: `type: { text: Ann, into: Name }`. In other apps, a field that has something in it is found by its hint as well. The reader is one file in `/data/local/tmp`; nothing is installed, and on a real phone the file is removed at the end.
- `permissions` in `launch` needs Android 11 or newer for `deny` and `ask`, and sets only what the app names in its manifest. `location: allow` does not include the location in the background.
- `zoom`, `clipboard` and `assertCopied` need an Android emulator that open-simulator started, or one started with `-grpc 8554 -grpc-use-token`. A real Android phone cannot do them.

## Browsers

- On phones in Firefox and Safari's engine, `doubleTap` double-clicks with a mouse, which a page that listens to touches only does not notice.
- After `zoom: in`, a page in a browser is larger than the screen, and `tree` lists only what still shows. Use `swipe` to move over it, or `zoom: out` first.
- WebKit on Linux shares Safari's engine, but it is not iOS Safari. Use `--target ios` for that.

- `network: slow` holds back the start of each request in every engine. Only Chromium also brings the data slowly, and there not in a frame from another site on a desktop.
- `assertContrast` cannot judge words on a picture or a gradient, under a filter or a shadow, or where something else is drawn behind or over them. The step says how many it left out; look at those in a screenshot.
- `assertFits` measures from left to right only. It does not see words that lie over each other or that are cut off at the bottom of a box, does not look into frames, and lists cut-off words only where the box that cuts them belongs to them.

## Web apps we tried

- A web app made with Flutter paints itself into a picture. In a browser, open-simulator switches on the description that Flutter keeps for screen readers, so steps find what it names. A widget without a label for them stays out of sight, and a slider counts in percent. A wheel takes the word or number to turn to, by the one it stands at: `type: { text: March, into: May }`. What the app itself fills into a field shows only once the field is tapped, and some search boxes take one `type` only, because Flutter switches them off after it. In a Flutter app, `Semantics(identifier: 'pay')` gives a button the id `pay`.
- Lists, sliders, switches and dates that a component kit draws itself work like the browser's own. We tried kits such as MUI (with MUI X), Ant Design (for React and Vue), Mantine, Chakra UI, Radix, HeroUI, Ark UI, Angular Material, Vuetify, PrimeVue, PrimeReact, Element Plus, Naive UI, Vuestic, Web Awesome, Fluent UI, Carbon, Blueprint, PatternFly, Headless UI, Base UI, Ionic, Ant Design Mobile, Vant, Quasar, Bootstrap, Semantic UI (as Fomantic UI), Materialize, Arco Design, TDesign, Primer, Grommet, Elastic UI, Evergreen, CoreUI, React Select, Cloudscape, DevExtreme, React Spectrum, Atlaskit, jQuery UI, Flowbite, Reka UI, Bits UI, SAP's UI5, Syncfusion, RSuite, React Widgets, Material Web, Varlet, Shoelace, Vaadin, Spectrum Web Components, Lion, Kobalte and Semi Design, and whole apps such as JupyterLab, Node-RED, Directus, MLflow, marimo, Wagtail, Label Studio, Strapi, Home Assistant, Dagster, Prefect, Airflow, pgAdmin, Django's admin (plain and with Unfold), React Admin, Keystone, Payload, Excalidraw, tldraw, changedetection.io, Swagger UI, TiddlyWiki and Actual Budget. Of what pages are often built with, we tried React Flow, Leaflet, ECharts (drawn as SVG), Monaco, FullCalendar, dnd-kit, SortableJS, Swiper, Embla, Vaul, cmdk, AG Grid, Tabulator, DataTables, Grid.js, jsTree, Cleave.js, AutoNumeric, Inputmask, Tribute, Dragula, FilePond, Uppy, Dropzone, PhotoSwipe, driver.js, intl-tel-input, flatpickr, IMask, Choices, Tom Select, Chosen, Selectize, Multiple Select, Virtual Select, SumoSelect, noUiSlider, Ion.RangeSlider, Pikaday, Tempus Dominus, Air Datepicker, ClockPicker, Cropper, React DayPicker, React Big Calendar, React Date Picker, React Time Picker, React Datetime, Svelte Select, Svelte MultiSelect, Solid Select, Vue Select, Vue Multiselect, Vue Datepicker, React Slider and Video.js. A list for several choices, or a calendar, that stays open over the next target is closed by a tap on an empty place beside it, and the step says so. So is an open menu that takes all taps from the page, as in Radix, shadcn/ui and Headless UI. `select` does the same for the list of the choice before. Text editors such as TipTap, Quill, TinyMCE, CKEditor 5, Trix, EasyMDE, Summernote, SunEditor, Jodit, Editor.js, Toast UI Editor, Pell and MediumEditor take text by the words above their buttons. Stars of a rating are found as `4 of 5` or `4 stars` where the kit marks them, and a rating that is a slider takes `type: { into: Stars, text: '4' }`. Where a page loses or shuffles the first letters typed into an empty field, `type` clears it and types once more. Where a kit says nowhere which tab or panel is open, as in Naive UI, check for its content instead of its `state`.
- Apps made with Python tools work like other pages in a browser. We tried Streamlit, Gradio, Dash, NiceGUI, Shiny, Panel, marimo, JupyterLab, Reflex, Mesop and Chainlit. Some take a value only once its field is closed, as Dash does with the number beside a slider: put `key: tab` after the `type` step. Streamlit takes a new date, time or color only once its field is closed, so put `key: escape` after a date or a color, and `key: tab` after a time. Its tables are painted into a picture, and in a browser their cells are found all the same: `tap: { text: 'false', inside: Ben }` ticks a box in the row of Ben, and `doubleTap: Ann` opens a cell, so that `type: "Zoe\n"` changes it. The same goes for other pages with a Glide Data Grid. Any other `canvas` can only be tapped by `x` and `y`.

## Several targets

- Letters that an English keyboard lacks, such as `é`, `中文` or emoji, are pasted into the field on Android and iOS. After a word, iOS puts a space in front of pasted text. A real Android phone cannot do that, and an emulator you started yourself needs `-grpc 8554 -grpc-use-token`.
- `longPress` holds a finger down on Android, iOS and phones in Chromium. Other browsers hold the mouse button, which a page that listens to touches only does not notice. On a phone, no tap follows in any of them.
