"""Stream just the selected Atlas import to the packer. Never generate plaintext in the web root."""
import sys, json, pathlib
import duckdb

if __name__ == '__main__':
    path = pathlib.Path(sys.argv[1]).resolve()
    if not path.name == 'manifest.json' or sys.stdout.isatty():
        raise ValueError('Run the packer with a specific Atlas manifest.')
    sheets=json.loads(path.read_text(encoding='utf8'))
    if not sheets:
        raise ValueError('This import contains no tables.')
    db=duckdb.connect(config={'threads':1})
    sys.stdout.reconfigure(encoding='utf8', newline='\n')
    def write(v):
        sys.stdout.write(json.dumps(v, default=str, ensure_ascii=False, separators=(',',':')))
    sys.stdout.write('[')
    for i,s in enumerate(sheets):
        f=(path.parent/s.pop('file')).resolve()
        if f.parent!=path.parent or f.suffix!='.parquet':
            raise ValueError('Invalid sheet path')
        result=db.execute('select * from read_parquet(?) order by _row',[str(f)])
        headers={d[0]:str(d[1]) for d in result.description}
        assert list(headers)==['_row']+[c['key'] for c in s['columns']]
        for c in s['columns']:
            c['sqlType']=headers[c['key']]
        if i: sys.stdout.write(',')
        sys.stdout.write('{"meta":')
        write(s)
        sys.stdout.write(',"rows":[')
        n=0
        while batch:=result.fetchmany(2000):
            for row in batch:
                if n: sys.stdout.write(',')
                write([row[0]]+[str(v) if v is not None else None for v in row[1:]])
                n+=1
        if n!=s['rows']: raise ValueError(f"Stored row count differs for {s['name']}")
        sys.stdout.write(']}')
    sys.stdout.write(']')
