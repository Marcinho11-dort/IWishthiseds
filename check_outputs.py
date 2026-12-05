import csv
with open('outputs/summary_metrics.csv') as f:
    for row in csv.DictReader(f):
        print(row['metric'] + ': ' + row['value'] + ' ' + row['unit'])
with open('outputs/validation_results.csv') as f:
    rows = list(csv.DictReader(f))
counts = {}
for r in rows:
    counts[r['category']] = counts.get(r['category'], 0) + 1
print('Validation counts:', counts)
print('Total:', len(rows))
print('Sum:', sum(counts.values()))
with open('outputs/priority_locations.csv') as f:
    prio = list(csv.DictReader(f))
print('Priority locations:', len(prio))