# JavaScript

JavaScript is the language web pages run. In dewcode a JavaScript cell shows what `console.log()` prints and the value of its last line. Names made with `var` carry on to the next JavaScript cell; names made with `let` and `const` stay inside their own cell. A JavaScript cell has no page to change: to make a page respond, use the **JavaScript** box of an HTML/CSS cell.

## Showing things

### console.log()
Shows values under the cell. Commas put a space between them.
```javascript
const name = "Aoife";
console.log("Hello", name);
```

### Template literals
Text between backticks can hold `${...}`, which is worked out and put into the text.
```javascript
const name = "Aoife";
const age = 15;
console.log(`${name} is ${age} years old.`);
```

## Names and types

### let, const and var
`const` makes a name that can't be given a new value; `let` makes one that can. Use `var` only to keep a name for the next cell.
```javascript
const pi = 3.14159;
let score = 0;
score = score + 10;
console.log(pi, score);
```

### The main types
A number, a string (text), a boolean (`true` or `false`), and `undefined` for "no value yet". `typeof` says which.
```javascript
console.log(typeof 42, typeof "hi", typeof true, typeof undefined);
```

### Changing type
`Number()` turns text into a number and `String()` turns a number into text.
```javascript
const text = "42";
console.log(Number(text) + 1);
console.log(String(7) + "!");
```

## Maths

### Arithmetic
`%` gives the remainder and `**` is "to the power of".
```javascript
console.log(7 + 2, 7 - 2, 7 * 2, 7 / 2, 7 % 2, 7 ** 2);
```

### The Math object
Rounding, largest and smallest, and square roots.
```javascript
console.log(Math.round(2.5), Math.floor(2.7), Math.ceil(2.1));
console.log(Math.max(4, 9, 2), Math.min(4, 9, 2), Math.sqrt(16));
```

### Random numbers
`Math.random()` gives a number from 0 up to (not including) 1. This makes a whole number from 1 to 6.
```javascript
const roll = Math.floor(Math.random() * 6) + 1;
console.log(roll);
```

## Text

### Length, capitals and searching
`.length` counts the characters; `.includes()` checks whether one piece of text is inside another.
```javascript
const word = "Hello";
console.log(word.length, word.toUpperCase(), word.includes("ell"));
```

### Splitting, slicing and replacing
`.split()` makes an array of pieces; `.slice(start, end)` takes part of the text.
```javascript
const colours = "red,green,blue".split(",");
console.log(colours);
console.log("JavaScript".slice(0, 4));
console.log("I like cats".replace("cats", "dogs"));
```

## Decisions

### if, else if, else
Runs a block only when its condition is true. The block goes in `{curly brackets}`.
```javascript
const mark = 72;
if (mark >= 85) {
  console.log("Distinction");
} else if (mark >= 40) {
  console.log("Pass");
} else {
  console.log("Try again");
}
```

### Comparing
Use `===` for "equal" and `!==` for "not equal": they also check the type, so `"5" === 5` is false. `&&` is "and", `||` "or", and `!` "not".
```javascript
const x = 5;
console.log(x === 5, x !== 5, x > 2 && x < 10, !(x > 2));
```

### The ternary operator
`condition ? a : b` gives `a` when the condition is true and `b` when it isn't.
```javascript
const age = 16;
const message = age >= 18 ? "adult" : "under 18";
console.log(message);
```

## Loops

### for
Counts with a number: where to start, when to keep going, and how to change each time.
```javascript
for (let i = 1; i <= 5; i++) {
  console.log(i, i * i);
}
```

### for...of
Takes each item of an array in turn.
```javascript
for (const fruit of ["apple", "banana", "cherry"]) {
  console.log(fruit.toUpperCase());
}
```

### while
Repeats while its condition is true. Something inside must change, or it never stops.
```javascript
let count = 3;
while (count > 0) {
  console.log(count);
  count--;
}
console.log("Lift off!");
```

## Arrays

### Making and reading an array
An array keeps values in order. `[0]` is the first item.
```javascript
const colours = ["red", "green", "blue"];
console.log(colours[0], colours.length);
```

### Changing an array
`.push()` adds to the end and `.pop()` takes the last item off.
```javascript
const items = ["a", "b"];
items.push("c");
const last = items.pop();
console.log(items, last);
```

### map, filter and join
`.map()` makes a new array by changing each item; `.filter()` keeps the items that pass a test.
```javascript
const numbers = [1, 2, 3, 4, 5];
console.log(numbers.map((n) => n * n));
console.log(numbers.filter((n) => n % 2 === 0));
console.log(numbers.join(" + "));
```

### Sorting numbers
`.sort()` sorts as text unless it's told how to compare, so give it `(a, b) => a - b` for numbers.
```javascript
const scores = [40, 100, 62];
console.log([...scores].sort((a, b) => a - b));
```

## Objects

### Making and reading an object
An object links names to values, in `{curly brackets}`. Read a value with a dot.
```javascript
const pet = { name: "Rex", kind: "dog", age: 3 };
console.log(pet.name, pet["age"]);
pet.age = 4;
console.log(Object.keys(pet));
```

### An array of objects
A common way to keep a table of data.
```javascript
const pets = [
  { name: "Rex", age: 3 },
  { name: "Tom", age: 5 },
];
for (const pet of pets) {
  console.log(`${pet.name} is ${pet.age}`);
}
```

## Functions

### function and return
A function is a named block of code you can run again and again.
```javascript
function area(width, height) {
  return width * height;
}
console.log(area(3, 4));
```

### Arrow functions
A shorter way to write a small function.
```javascript
const double = (n) => n * 2;
console.log(double(21));
```

## Errors

### try and catch
Runs the `try` block, and if an error happens, runs the `catch` block instead of stopping.
```javascript
try {
  JSON.parse("not json");
} catch (error) {
  console.log("That didn't work:", error.message);
}
```
