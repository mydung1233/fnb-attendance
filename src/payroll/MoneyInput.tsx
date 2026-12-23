import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { amountDigits, amountText } from './model';

type Props = Pick<TextInputProps, 'style' | 'accessibilityLabel' | 'placeholder' | 'editable'> & {
  value: string;
  onChangeText: (text: string) => void;
};

export function MoneyInput({ value, onChangeText, ...props }: Props) {
  const [focused, setFocused] = useState(false);
  return <TextInput {...props} keyboardType="number-pad" value={amountText(value, focused)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onChangeText={text => onChangeText(amountDigits(text) ?? text)} />;
}
