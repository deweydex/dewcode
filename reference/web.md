# HTML & CSS

A Web cell has three tabs. **HTML** says what is on the page: headings, paragraphs, pictures, links. **CSS** says how it looks: colours, sizes, spacing. **JavaScript** says what the page does. Press **Insert** and each example goes into the right tab. The page is under the code, and changes as you type. Would you like the page beside your code? Press **Show on the Canvas** above the page.

A website has the same three parts, in three files. Press **+** by **My work** and choose **New website**. You get three empty files. Write some HTML, or press **A small working page** to start from one. The page appears on the Canvas, and changes as you type.

## Colour

### Picking a colour
CSS takes a colour as a name like `teal`, a hex code like `#2a7f62`, or `rgb(42, 127, 98)`. Pick one, then copy it in the form you need.

::colour-picker

## Page structure

### Headings and paragraphs
`<h1>` is the biggest heading and `<h6>` the smallest. `<p>` is a paragraph. Every opening tag like `<p>` has a closing tag like `</p>`.
```html
<h1>My page</h1>
<h2>About me</h2>
<p>I like coding and football.</p>
```

### Bold, italics and line breaks
`<strong>` marks important words (shown bold) and `<em>` stressed ones (shown in italics). `<br>` starts a new line and has no closing tag.
```html
<p>This is <strong>important</strong> and this is <em>stressed</em>.<br>A new line.</p>
```

### Links
`<a>` makes a link; `href` says where it goes.
```html
<a href="https://www.wikipedia.org">Go to Wikipedia</a>
```

### Pictures
`<img>` shows a picture; `alt` describes it for anyone who can't see it. It has no closing tag. `src` is a web address, or the path of a picture in My work: `<img src="cat.png" alt="A cat">`.
```html
<img src="https://picsum.photos/300/200" alt="A random photo" width="300">
```

### Lists
`<ul>` is a list with bullets and `<ol>` a numbered one. Each item is an `<li>`.
```html
<ul>
  <li>Bread</li>
  <li>Milk</li>
</ul>
<ol>
  <li>Mix</li>
  <li>Bake</li>
</ol>
```

### Boxes: div and span
`<div>` is a box on its own line, for grouping parts of a page. `<span>` marks part of a line. Neither looks like anything until CSS styles it.
```html
<div class="card">
  <h2>Rex</h2>
  <p>A <span class="highlight">very good</span> dog.</p>
</div>
```

### Tables
`<table>` holds rows (`<tr>`); each row holds heading cells (`<th>`) or ordinary cells (`<td>`).
```html
<table>
  <tr><th>Name</th><th>Age</th></tr>
  <tr><td>Rex</td><td>3</td></tr>
  <tr><td>Tom</td><td>5</td></tr>
</table>
```

### Buttons and text boxes
`<input>` is a box to type in; `<label>` names it. `<button>` is a button.
```html
<label for="name">Your name</label>
<input id="name" type="text" placeholder="Type here">
<button>Say hello</button>
```

### A button that does something
The cell's JavaScript makes the page respond. Put the HTML in the HTML tab and the JavaScript in the JavaScript tab; pressing the button changes the text. What `console.log()` prints shows under the page.
```html
<button id="go">Press me</button>
<p id="message">Waiting…</p>
```
```javascript
document.getElementById("go").addEventListener("click", () => {
  document.getElementById("message").textContent = "Pressed!";
});
```

## Changing a page

### Point and change
Which lines make this heading look like this? Press **Point and change** above the page, then press the heading. A new tab gathers its lines from the HTML, the CSS and the JavaScript. Press a thing's words twice and you can type on the page itself: links and bold words stay as they are. **Use the page** makes its buttons and links work again.
```html
<h1>Press me, then find my CSS</h1>
```

### Sliders for numbers and colours
In your CSS, press a number or a colour. A slider appears, and the page changes as you drag. With the keyboard, press **Alt+Enter** on the line, then use the arrow keys.
```css
h1 {
  font-size: 60px;
  color: teal;
}
```

## A website in files

### Joining the three files
The page is the HTML file. A `<link>` in its `<head>` brings in the CSS file, and a `<script>` before `</body>` brings in the JavaScript file, once everything above is on the page. If a line is missing, the Canvas says so, and **Add the line** writes the line for you. The names have to match: `style.css` is not `Style.css` on many websites. When you rename a file in My work, dewcode changes the name in your code too.
```html
<!doctype html>
<html lang="en">
<head>
  <title>My website</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Hello!</h1>
  <script src="script.js"></script>
</body>
</html>
```

### Another page
Make a second HTML file in the same folder, and link to it by its name. Press the link on the Canvas and its files open here.
```html
<a href="about.html">About me</a>
```

## Choosing what to style

### Selectors
A CSS rule starts with a selector saying what it styles: a tag name, a `.class`, or an `#id`. The styles go in `{curly brackets}`, each ending with `;`.
```css
p {
  color: navy;
}
.card {
  background: lightyellow;
}
#title {
  font-size: 40px;
}
```

### Hover
`:hover` styles something while the mouse is over it.
```css
button:hover {
  background: gold;
}
```

## Colours and text

### Colour and background
`color` is the colour of the text; `background` is the colour behind it.
```css
body {
  color: #1b2440;
  background: #f3f7fb;
}
```

### Fonts and sizes
`font-family` picks a typeface, `font-size` its size, and `font-weight: bold` makes it bold.
```css
h1 {
  font-family: Georgia, serif;
  font-size: 2.5rem;
  font-weight: bold;
}
```

### Lining up text
`text-align` lines text up on the `left`, `center` or `right`.
```css
h1 {
  text-align: center;
}
```

## Space and boxes

### Padding, border and margin
Every element is a box. **Padding** is space inside the border, **border** is the line around it, and **margin** is space outside it.
```css
.card {
  padding: 16px;
  border: 2px solid teal;
  margin: 12px;
  border-radius: 8px;
}
```

### Width and height
`width` and `height` set a box's size. `max-width` stops it growing past a size.
```css
img {
  max-width: 100%;
  height: auto;
}
.card {
  width: 250px;
}
```

### Units
`px` is a fixed size; `rem` is a size compared with the page's text, so it grows when someone makes their text bigger; `%` is a share of the box it's in.
```css
p {
  font-size: 1.1rem;
  width: 80%;
  margin-bottom: 12px;
}
```

## Layout

### Flexbox: side by side
`display: flex` puts the boxes inside side by side. `gap` adds space between them.
```css
.row {
  display: flex;
  gap: 12px;
  justify-content: center;
  align-items: center;
}
```

### Phones and wide screens
The lines inside `@media` are used only when the page fits what the brackets say. This one gives a narrow screen smaller words. Press the phone above the page to see the page at that width. The line under the page has the widths where your CSS changes, and a press on one shows the page there.
```css
@media (max-width: 600px) {
  h1 {
    font-size: 32px;
  }
}
```

### Grid: rows and columns
`display: grid` lays boxes out in columns. `1fr 1fr 1fr` makes three equal columns.
```css
.gallery {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
}
```
