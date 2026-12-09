import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { filterPopoverStyles as s } from '@/src/styles/filterPopover.styles';
import { FilterPopover } from './FilterPopover';

type Option = { id: string; label: string };

function Options({ options, value, searchable, emptyText, select }: {
  options: Option[]; value: string | undefined; searchable?: boolean; emptyText: string; select: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [focus, setFocus] = useState<string>();
  const visible = options.filter(option => option.label.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
  return <View>
    {searchable && <TextInput accessibilityLabel="Tìm lựa chọn" placeholder="Tìm lựa chọn"
      value={search} onChangeText={setSearch} style={s.search} />}
    {!visible.length && <Text style={s.label}>{emptyText}</Text>}
    {visible.map(option => {
      const selected = option.id === value;
      return <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected }}
        onFocus={() => setFocus(option.id)} onBlur={() => setFocus(undefined)} onPress={() => select(option.id)}
        style={({ hovered, pressed }) => [s.option, selected && s.active, (hovered || pressed || focus === option.id) && s.focus]}>
        <Text style={s.label}>{option.label}</Text>{selected && <Text style={s.check} accessibilityElementsHidden importantForAccessibility="no">✓</Text>}
      </Pressable>;
    })}
  </View>;
}

export function FilterSelect({ label, options, value, onChange, searchable, disabled, prefix = false, emptyText = 'Chưa có lựa chọn' }: {
  label: string; options: Option[]; value: string | undefined; onChange: (id: string) => void;
  searchable?: boolean; disabled?: boolean; prefix?: boolean; emptyText?: string;
}) {
  const selected = options.find(option => option.id === value)?.label ?? 'Chọn';
  return <FilterPopover label={label} caption={prefix ? `${label}: ${selected}` : selected} disabled={disabled}>
    {close => <Options options={options} value={value} searchable={searchable} emptyText={emptyText}
      select={id => { onChange(id); close(); }} />}
  </FilterPopover>;
}
