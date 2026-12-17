# SQL

SQL asks questions of tables. Every SQL cell in a notebook uses the same database, and Python sees it as `db`. Each example makes the table it needs, so it runs on its own.

## Making tables

### CREATE TABLE
Makes a table and names its columns. `INTEGER` holds whole numbers, `REAL` decimals and `TEXT` words.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
```

### INSERT
Adds rows. Text goes in single quotes.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
INSERT INTO pets VALUES ('Rex', 'dog', 3), ('Tom', 'cat', 5), ('Bo', 'dog', 2);
```

### A key for each row
`PRIMARY KEY` gives each row a number of its own, filled in for you.
```sql
CREATE TABLE IF NOT EXISTS pupils (id INTEGER PRIMARY KEY, name TEXT);
INSERT INTO pupils (name) VALUES ('Ann'), ('Ben');
SELECT * FROM pupils;
```

## Asking questions

### SELECT
Picks columns from a table. `*` means every column.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT name, age FROM pets;
```

### WHERE
Keeps only the rows where a condition is true.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets WHERE kind = 'dog' AND age < 5;
```

### ORDER BY and LIMIT
Sorts the rows (`DESC` for largest first) and keeps only the first few.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets ORDER BY age DESC LIMIT 3;
```

### DISTINCT
Shows each different value once.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT DISTINCT kind FROM pets;
```

## Conditions

### Comparing
`=` and `<>` (not equal), `<`, `<=`, `>`, `>=`. `AND`, `OR` and `NOT` join conditions.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets WHERE kind <> 'cat' OR age >= 10;
```

### LIKE
Matches a pattern: `%` stands for any letters.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets WHERE name LIKE 'R%';
```

### BETWEEN and IN
`BETWEEN` includes both ends; `IN` matches any value in a list.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets WHERE age BETWEEN 2 AND 4 AND kind IN ('dog', 'rabbit');
```

### Empty values
A missing value is `NULL`. Test for it with `IS NULL`, never `= NULL`.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT * FROM pets WHERE age IS NULL;
```

## Summing up

### COUNT, SUM, AVG, MIN, MAX
Work out one value from many rows. `AS` gives the result a name.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT COUNT(*) AS how_many, AVG(age) AS average_age, MAX(age) AS oldest FROM pets;
```

### GROUP BY
Sums up each group of rows on its own.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT kind, COUNT(*) AS how_many FROM pets GROUP BY kind;
```

### HAVING
Like `WHERE`, but for groups, after they are summed up.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT kind, COUNT(*) AS how_many FROM pets GROUP BY kind HAVING COUNT(*) > 1;
```

## Joining tables

### JOIN
Puts rows from two tables side by side wherever a column matches.
```sql
CREATE TABLE IF NOT EXISTS owners (pet TEXT, owner TEXT);
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
SELECT pets.name, owners.owner FROM pets JOIN owners ON owners.pet = pets.name;
```

## Changing data

### UPDATE
Changes values in the rows that match. Without `WHERE` it changes every row.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
UPDATE pets SET age = age + 1 WHERE name = 'Rex';
```

### DELETE
Removes the rows that match. Without `WHERE` it removes every row.
```sql
CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER);
DELETE FROM pets WHERE kind = 'cat';
```

### DROP TABLE
Removes a whole table.
```sql
DROP TABLE IF EXISTS old_scores;
```

## From Python

### A query into pandas
`pd.read_sql()` runs a query and gives back a DataFrame. This one goes in a Python cell.
```python
import pandas as pd

db.execute("CREATE TABLE IF NOT EXISTS pets (name TEXT, kind TEXT, age INTEGER)")
pd.read_sql("SELECT * FROM pets", db)
```

### A table from pandas
`.to_sql()` saves a DataFrame as a table that SQL cells can ask about. This one goes in a Python cell.
```python
import pandas as pd

marks = pd.DataFrame({"name": ["Ann", "Ben"], "mark": [72, 85]})
marks.to_sql("marks", db, if_exists="replace", index=False)
```
