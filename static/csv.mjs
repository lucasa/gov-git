import {parse} from 'csv-parse/sync';
import {assemble,parseTable} from '../shared/schema.mjs';

export function prepareFile(bytes){
  const content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const delimiter=content.split(/[\r\n]/,1)[0].includes(';')?';':',';
  const line=content.match(/\r\n|\r|\n/)?.[0]||'\n';
  const records=parse(content,{info:true,skip_empty_lines:true,delimiter});
  const header=records[0].record.map(s=>s.trim());
  const escape=s=>s.includes(delimiter)||/["\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
  return {
    header,
    // csv-parse offsets count UTF-8 bytes, including quoted fields with newlines.
    change(index,row){
      const next=header.map(field=>escape(row[field])).join(delimiter);
      const original=new TextEncoder().encode(content);
      const decode=a=>new TextDecoder().decode(a);
      if(index===records.length-1)return content+(/[\r\n]$/.test(content)?'':line)+next+line;
      const before=records[index].info.bytes,after=records[index+1].info.bytes;
      const old=decode(original.slice(before,after));
      return decode(original.slice(0,before))+(old.match(/^(?:\r\n|\n|\r)*/)?.[0]||'')+next+
        (old.match(/(?:\r\n|\n|\r)$/)?.[0]||'')+decode(original.slice(after));
    },
  };
}
export function validateEdit(tables,name,csv){
  const next=parseTable(name,new TextEncoder().encode(csv));
  assemble({...tables,[name]:next});
  return next;
}
