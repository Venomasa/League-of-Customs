import json

with open('src/js/comic_data.js', 'r', encoding='utf-8') as f:
    content = f.read()

start = content.find('const OFFICIAL_COMICS_DATABASE =') + len('const OFFICIAL_COMICS_DATABASE =')
end = content.rfind('];') + 1
s = content[start:end].strip()

data = json.loads(s)

print(f"Total comics in database: {len(data)}")
for c in data:
    issues = c.get('issues', [])
    pages = [len(i.get('pages', [])) for i in issues]
    print(f"ID: {c['id']:<20} Title: {c['title']:<30} Issues: {len(issues):<3} Pages: {pages}")
