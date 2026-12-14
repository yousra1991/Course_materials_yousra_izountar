/* "Swing help" tab of the TP exam: a short memo of Java Swing, the notions of the labs.
   It gives the classes and methods, never the answer of a question: the examples use other
   subjects (a library, a sports club). To change it, edit the cards below.
   Each card: t = title, k = extra words for the search, p = text (HTML), c = example (Java 8). */
window.SWING_HELP = [
{t:'Skeleton of a window', k:'jframe main invokelater class start',
 p:'A class that extends <code>JFrame</code>. Build the components in the constructor, then <code>pack()</code> and <code>setVisible(true)</code> <b>at the end</b>. Start it in <code>main</code> with <code>SwingUtilities.invokeLater</code>.',
 c:`import javax.swing.*;
import java.awt.*;

public class LibraryWindow extends JFrame {
    public LibraryWindow() {
        super("Library");                              // title
        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE); // or DISPOSE_ON_CLOSE for a second window
        setLayout(new BorderLayout(8, 8));
        add(new JLabel("Welcome"), BorderLayout.NORTH);
        pack();                                        // or setSize(400, 300);
        setLocationRelativeTo(null);                   // centre of the screen
        setVisible(true);                              // always the last line
    }
    public static void main(String[] args) {
        SwingUtilities.invokeLater(() -> new LibraryWindow());
    }
}`},
{t:'JPanel and layout managers', k:'borderlayout flowlayout gridlayout boxlayout layout panel border empty',
 p:'A <code>JPanel</code> groups components. Its layout decides where they go:<ul><li><b>BorderLayout</b>: 5 zones NORTH, SOUTH, EAST, WEST, CENTER (CENTER takes the free space).</li><li><b>FlowLayout</b>: one after the other, on a line (LEFT, CENTER, RIGHT).</li><li><b>GridLayout(rows, cols, hgap, vgap)</b>: a grid of cells of the same size (label + field forms).</li></ul>Put panels inside panels to build a screen.',
 c:`JPanel form = new JPanel(new GridLayout(2, 2, 6, 6));   // 2 rows, 2 columns
form.add(new JLabel("Title:"));  form.add(new JTextField(15));
form.add(new JLabel("Author:")); form.add(new JTextField(15));
form.setBorder(BorderFactory.createEmptyBorder(10, 10, 10, 10));   // margin
JPanel buttons = new JPanel(new FlowLayout(FlowLayout.RIGHT));
buttons.add(new JButton("Save"));
frame.add(form, BorderLayout.CENTER);
frame.add(buttons, BorderLayout.SOUTH);`},
{t:'Text: JLabel, JTextField, JPasswordField, JTextArea', k:'label textfield text area password gettext settext trim',
 p:'<code>getText()</code> reads, <code>setText(...)</code> writes. Use <code>trim()</code> to remove spaces. A <code>JTextArea</code> goes inside a <code>JScrollPane</code>. A password: <code>new String(pass.getPassword())</code>.',
 c:`JLabel lbl = new JLabel("Member name:");
JTextField name = new JTextField(20);          // 20 = width in columns
JPasswordField pass = new JPasswordField(12);
JTextArea notes = new JTextArea(4, 25);        // 4 rows, 25 columns
notes.setLineWrap(true);
panel.add(lbl); panel.add(name); panel.add(pass);
panel.add(new JScrollPane(notes));
String who = name.getText().trim();
String pwd = new String(pass.getPassword());`},
{t:'JButton and events (ActionListener)', k:'button listener addactionlistener lambda click event actionevent',
 p:'A click calls the code given to <code>addActionListener</code>. With Java 8, write it as a lambda: <code>e -&gt; { ... }</code>. The same listener can serve several buttons: <code>e.getSource()</code> tells which one.',
 c:`JButton borrow = new JButton("Borrow");
borrow.addActionListener(e -> {
    System.out.println("Borrow clicked");
});
JButton cancel = new JButton("Cancel");
cancel.addActionListener(e -> frame.dispose());   // close this window
borrow.setEnabled(false);                         // grey, cannot be clicked
borrow.setToolTipText("Choose a book first");`},
{t:'JCheckBox and JRadioButton (ButtonGroup)', k:'checkbox radio buttongroup isselected setselected choice',
 p:'<code>isSelected()</code> tells if it is ticked. Radio buttons must be put in a <b>ButtonGroup</b>, so that only one can be chosen (the group is not added to the panel).',
 c:`JCheckBox newsletter = new JCheckBox("Receive the newsletter");
JRadioButton adult = new JRadioButton("Adult", true);
JRadioButton child = new JRadioButton("Child");
ButtonGroup age = new ButtonGroup();
age.add(adult); age.add(child);
panel.add(newsletter); panel.add(adult); panel.add(child);
boolean wants = newsletter.isSelected();
String category = adult.isSelected() ? "Adult" : "Child";`},
{t:'JComboBox and JSpinner', k:'combo combobox list choice spinner number spinnernumbermodel getselecteditem getvalue',
 p:'A <code>JComboBox</code> shows a list to choose one value: <code>getSelectedItem()</code>, <code>getSelectedIndex()</code> (-1 = nothing). A <code>JSpinner</code> chooses a number between a minimum and a maximum.',
 c:`String[] sports = {"Football", "Tennis", "Swimming"};
JComboBox<String> sport = new JComboBox<>(sports);
String chosen = (String) sport.getSelectedItem();
JSpinner players = new JSpinner(new SpinnerNumberModel(2, 1, 22, 1)); // value, min, max, step
int n = (Integer) players.getValue();
sport.addActionListener(e -> System.out.println(sport.getSelectedItem()));`},
{t:'Menus: JMenuBar, JMenu, JMenuItem', k:'menu menubar menuitem setjmenubar separator accelerator mnemonic',
 p:'The bar is set on the frame with <code>setJMenuBar</code> (not <code>add</code>). A <code>JMenuItem</code> reacts like a button.',
 c:`JMenuBar bar = new JMenuBar();
JMenu file = new JMenu("File");
JMenuItem open = new JMenuItem("Open");
JMenuItem quit = new JMenuItem("Quit");
quit.addActionListener(e -> frame.dispose());
file.add(open); file.addSeparator(); file.add(quit);
bar.add(file);
frame.setJMenuBar(bar);`},
{t:'JTabbedPane and JScrollPane', k:'tabs tabbedpane addtab scroll scrollpane',
 p:'A <code>JTabbedPane</code> shows one panel per tab. A <code>JScrollPane</code> adds scroll bars around a big component (text area, list, table).',
 c:`JTabbedPane tabs = new JTabbedPane();
tabs.addTab("Members", new JPanel());
tabs.addTab("Events", new JPanel());
frame.add(tabs, BorderLayout.CENTER);
JTextArea history = new JTextArea(6, 30);
JScrollPane scroll = new JScrollPane(history);`},
{t:'JList (DefaultListModel)', k:'list jlist defaultlistmodel addelement remove getselectedvalue selection',
 p:'The values are kept in a <code>DefaultListModel</code>: add or remove in the model, the list is drawn again by itself.',
 c:`DefaultListModel<String> model = new DefaultListModel<>();
model.addElement("Tennis club");
model.addElement("Chess club");
JList<String> clubs = new JList<>(model);
clubs.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
panel.add(new JScrollPane(clubs));
String sel = clubs.getSelectedValue();        // null if nothing is selected
int i = clubs.getSelectedIndex();             // -1 if nothing is selected
if (i >= 0) model.remove(i);`},
{t:'JTable (DefaultTableModel)', k:'table jtable defaulttablemodel addrow removerow getvalueat rowcount column',
 p:'The rows are kept in a <code>DefaultTableModel</code>. Always put the table in a <code>JScrollPane</code> (or the column titles are not shown).',
 c:`String[] cols = {"Title", "Author", "Year"};
DefaultTableModel books = new DefaultTableModel(cols, 0);   // 0 rows at the start
books.addRow(new Object[]{"Dune", "Herbert", 1965});
JTable table = new JTable(books);
frame.add(new JScrollPane(table), BorderLayout.CENTER);
int row = table.getSelectedRow();                // -1 if nothing is selected
if (row >= 0) {
    Object title = books.getValueAt(row, 0);
    books.removeRow(row);
}
int count = books.getRowCount();`},
{t:'Dialog boxes: JOptionPane', k:'joptionpane message dialog confirm input showmessagedialog showconfirmdialog showinputdialog error warning',
 p:'Ready-made windows. The first argument is the parent window (<code>this</code> in the frame).',
 c:`JOptionPane.showMessageDialog(frame, "Saved.");
JOptionPane.showMessageDialog(frame, "The name is empty.", "Error", JOptionPane.ERROR_MESSAGE);
int answer = JOptionPane.showConfirmDialog(frame, "Delete this member?", "Confirm",
        JOptionPane.YES_NO_OPTION);
if (answer == JOptionPane.YES_OPTION) { /* delete */ }
String city = JOptionPane.showInputDialog(frame, "City:");  // null if Cancel`},
{t:'Checking the input and giving feedback', k:'validation check empty number parseint numberformatexception error message color feedback requestfocus',
 p:'Check before using a value: empty field, not a number, out of range. Say <b>what</b> is wrong and <b>where</b>, and put the cursor in the field.',
 c:`String txt = ageField.getText().trim();
if (txt.isEmpty()) {
    JOptionPane.showMessageDialog(frame, "Write the age.", "Missing value", JOptionPane.WARNING_MESSAGE);
    ageField.requestFocus();
    return;
}
try {
    int age = Integer.parseInt(txt);
    status.setText("OK");                       // feedback in a JLabel
    status.setForeground(new Color(0, 128, 0));
} catch (NumberFormatException ex) {
    status.setText("The age must be a number.");
    status.setForeground(Color.RED);
}`},
{t:'Appearance', k:'font color background foreground border titledborder size preferredsize icon',
 p:'Fonts, colours and borders.',
 c:`JLabel title = new JLabel("Sports club", SwingConstants.CENTER);
title.setFont(new Font("SansSerif", Font.BOLD, 18));
title.setForeground(Color.WHITE);
title.setOpaque(true);                          // needed to see the background of a JLabel
title.setBackground(new Color(30, 90, 160));
JPanel box = new JPanel();
box.setBorder(BorderFactory.createTitledBorder("Member"));
JButton ok = new JButton("OK");
ok.setPreferredSize(new Dimension(90, 30));`},
{t:'Common errors', k:'error mistake nothing shown empty window exception',
 p:'<ul><li><b>Empty or tiny window</b>: <code>pack()</code> or <code>setSize</code> missing, or <code>setVisible(true)</code> called <b>before</b> adding the components.</li><li><b>Two radio buttons selected</b>: they are not in the same <code>ButtonGroup</code>.</li><li><b>NumberFormatException</b>: <code>Integer.parseInt</code> on an empty field or on text.</li><li><b>Table without titles</b>: the <code>JTable</code> is not in a <code>JScrollPane</code>.</li><li><b>A component is missing</b>: the same component was added twice (it moves to the last place), or two components were put in the same BorderLayout zone.</li><li><b>NullPointerException</b>: a field used in a listener was never created (<code>= new ...</code>).</li><li><b>Compiler error "class X is public, should be declared in a file named X.java"</b>: keep the class name of the starting code.</li></ul>'}
];
