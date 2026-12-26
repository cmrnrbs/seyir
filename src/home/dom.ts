// Small helpers for building the start screen's pieces.
import { icon, type IconName } from '../shared/icons';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function button(label: string, onPress: () => void, className = '', iconName?: IconName): HTMLButtonElement {
  const node = element('button', className);
  node.type = 'button';
  if (iconName) node.append(icon(iconName));
  node.append(label);
  node.addEventListener('click', onPress);
  return node;
}
